import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'crypto';
import { Model } from 'mongoose';
import { toDecimal128 } from '@common/utils/decimal.util';
import { INVESTMENT_POLICY } from '@modules/investment/investment.policy';
import {
  SetupAutoInvestDto,
  UpdateAutoInvestDto,
} from './dto/setup-auto-invest.dto';
import { AutoInvestConfig } from './schemas/auto-invest-config.schema';
import { AutoInvestExecution } from './schemas/auto-invest-execution.schema';
import { AutoInvestBudgetTransaction } from './schemas/auto-invest-budget-transaction.schema';
import { BankingService } from '@modules/banking/banking.service';

@Injectable()
export class AutoInvestService {
  constructor(
    @InjectModel(AutoInvestConfig.name)
    private readonly configs: Model<AutoInvestConfig>,
    @InjectModel(AutoInvestExecution.name)
    private readonly executions: Model<AutoInvestExecution>,
    @InjectModel(AutoInvestBudgetTransaction.name)
    private readonly budgetTransactions: Model<AutoInvestBudgetTransaction>,
    private readonly banking: BankingService,
  ) {}

  async get(investorId: string) {
    const config = await this.configs.findOne({ investorId }).exec();
    if (!config) return null;
    if (!this.isConfigured(config)) return null;
    const matchedLoansCount = await this.executions.countDocuments({
      configId: config.id,
      status: 'COMPLETED',
    });
    const result = config.toJSON();
    const configVersion =
      Number.isInteger(result.configVersion) && result.configVersion >= 1
        ? result.configVersion
        : 1;
    if (result.configVersion !== configVersion) {
      await this.configs
        .updateOne(
          { id: config.id, $or: [{ configVersion: { $exists: false } }, { configVersion: null }] },
          { $set: { configVersion } },
        )
        .exec();
    }
    return {
      ...result,
      configVersion,
      loanProductIds: Array.isArray(result.loanProductIds) ? result.loanProductIds : [],
      matchedLoansCount,
      riskLevels: Array.isArray(result.riskLevels) ? result.riskLevels : [],
      termRanges: Array.isArray(result.termRanges) ? result.termRanges : [],
    };
  }

  async setup(investorId: string, input: SetupAutoInvestDto) {
    this.validateSetup(input);
    const existing = await this.configs.findOne({ investorId }).exec();
    if (existing && this.isConfigured(existing)) {
      throw new ConflictException('Auto Invest is already configured');
    }
    if (
      existing &&
      (Number(existing.activePrincipal?.toString() ?? 0) > 0 ||
        Number(existing.reservedAmount?.toString() ?? 0) > 0)
    ) {
      throw new ConflictException(
        'Incomplete Auto Invest configuration still has committed investments',
      );
    }
    const signedAt = new Date();
    const mandatePayload = {
      autoReinvest: input.autoReinvest,
      investorId,
      loanProductIds: [...new Set(input.loanProductIds)].sort((a, b) => a - b),
      maxInterestRate: input.maxInterestRate,
      minInterestRate: input.minInterestRate,
      perBorrowerLimit: input.perBorrowerLimit,
      perLoanAmount: input.perLoanAmount,
      riskLevels: [...new Set(input.riskLevels)].sort(),
      signedAt: signedAt.toISOString(),
      termRanges: input.termRanges,
      totalBudget: input.totalBudget,
    };
    const mandateDocumentHash = createHash('sha256')
      .update(JSON.stringify(mandatePayload))
      .digest('hex');

    return this.configs
      .findOneAndUpdate(
        { investorId },
        {
          $set: {
            ...mandatePayload,
            cancelledAt: null,
            eligibleAmount: toDecimal128(input.totalBudget),
            mandateDocumentHash,
            pausedAt: null,
            sourceSavingsAccountId: input.sourceSavingsAccountId ?? null,
            status: 'ACTIVE',
            totalBudget: toDecimal128(input.totalBudget),
            perLoanAmount: toDecimal128(input.perLoanAmount),
            perBorrowerLimit: toDecimal128(input.perBorrowerLimit),
            minInterestRate: toDecimal128(input.minInterestRate, 4),
            maxInterestRate: toDecimal128(input.maxInterestRate, 4),
          },
          $inc: { configVersion: 1, mandateVersion: 1 },
          $setOnInsert: {
            activePrincipal: toDecimal128(0),
            reservedAmount: toDecimal128(0),
          },
        },
        { new: true, setDefaultsOnInsert: true, upsert: true },
      )
      .exec();
  }

  /**
   * Validate all deterministic mandate rules before the controller consumes
   * the one-time transaction credentials. This keeps a rejected edit/setup
   * from burning a valid Smart OTP for the current TOTP window.
   */
  async validateForSigning(
    investorId: string,
    input: SetupAutoInvestDto | UpdateAutoInvestDto,
  ) {
    this.validateSetup(input);

    if (!('configVersion' in input)) {
      const existing = await this.configs.findOne({ investorId }).exec();
      if (existing && this.isConfigured(existing)) {
        throw new ConflictException('Auto Invest is already configured');
      }
      if (
        existing &&
        (Number(existing.activePrincipal?.toString() ?? 0) > 0 ||
          Number(existing.reservedAmount?.toString() ?? 0) > 0)
      ) {
        throw new ConflictException(
          'Incomplete Auto Invest configuration still has committed investments',
        );
      }
      return;
    }

    const current = await this.configs.findOne({ investorId }).exec();
    if (!current) {
      throw new NotFoundException('Auto Invest configuration not found');
    }
    if (current.configVersion !== input.configVersion) {
      throw new ConflictException(
        'Auto Invest configuration changed; reload and try again',
      );
    }

    const committed =
      Number(current.activePrincipal.toString()) +
      Number(current.reservedAmount.toString()) +
      Number(current.eligibleAmount.toString());
    if (input.totalBudget < committed) {
      throw new BadRequestException(
        `Total budget cannot be below committed and eligible amount ${committed}`,
      );
    }
  }

  async pause(investorId: string) {
    return this.changeStatus(investorId, 'ACTIVE', 'PAUSED');
  }

  async update(investorId: string, input: UpdateAutoInvestDto) {
    this.validateSetup(input);
    const current = await this.configs.findOne({ investorId }).exec();
    if (!current)
      throw new NotFoundException('Auto Invest configuration not found');
    if (current.configVersion !== input.configVersion) {
      throw new ConflictException(
        'Auto Invest configuration changed; reload and try again',
      );
    }

    const committed =
      Number(current.activePrincipal.toString()) +
      Number(current.reservedAmount.toString()) +
      Number(current.eligibleAmount.toString());
    if (input.totalBudget < committed) {
      throw new BadRequestException(
        `Total budget cannot be below committed and eligible amount ${committed}`,
      );
    }

    const signedAt = new Date();
    const mandatePayload = this.mandatePayload(investorId, input, signedAt);
    const mandateDocumentHash = this.hashMandate(mandatePayload);
    const updated = await this.configs
      .findOneAndUpdate(
        { investorId, configVersion: input.configVersion },
        {
          $set: {
            ...mandatePayload,
            mandateDocumentHash,
            maxInterestRate: toDecimal128(input.maxInterestRate, 4),
            minInterestRate: toDecimal128(input.minInterestRate, 4),
            perBorrowerLimit: toDecimal128(input.perBorrowerLimit),
            perLoanAmount: toDecimal128(input.perLoanAmount),
            totalBudget: toDecimal128(input.totalBudget),
          },
          $inc: { configVersion: 1, mandateVersion: 1 },
        },
        { new: true },
      )
      .exec();
    if (!updated) {
      throw new ConflictException(
        'Auto Invest configuration changed; reload and try again',
      );
    }
    return updated;
  }

  async resume(investorId: string) {
    return this.changeStatus(investorId, 'PAUSED', 'ACTIVE');
  }

  async topUp(investorId: string, amount: number, idempotencyKey: string) {
    if (amount % INVESTMENT_POLICY.inMultiplesOf !== 0) {
      throw new BadRequestException(
        'Top-up amount must be a multiple of 100000 VND',
      );
    }
    const config = await this.configs
      .findOne({ investorId, status: { $ne: 'CANCELLED' } })
      .exec();
    if (!config)
      throw new NotFoundException('Auto Invest configuration not found');
    const existing = await this.budgetTransactions
      .findOne({ investorId, idempotencyKey })
      .exec();
    if (existing) {
      if (Number(existing.amount.toString()) !== amount) {
        throw new ConflictException(
          'Idempotency key was already used with another amount',
        );
      }
      return config;
    }

    const accounts = await this.banking.listAccounts(investorId);
    const sourceAccount = config.sourceSavingsAccountId
      ? accounts.accounts.find(
          (account) => account.id === config.sourceSavingsAccountId,
        )
      : (accounts.accounts.find((account) => account.isDefault) ??
        accounts.accounts[0]);
    if (!sourceAccount || sourceAccount.status.toUpperCase() !== 'ACTIVE') {
      throw new BadRequestException(
        'A valid source savings account is required',
      );
    }
    const reserved = Number(config.reservedAmount.toString());
    const eligible = Number(config.eligibleAmount.toString());
    const walletAssignable = Math.max(
      0,
      sourceAccount.availableBalance - eligible - reserved,
    );
    if (walletAssignable < amount) {
      throw new BadRequestException(
        'Source savings account balance is insufficient',
      );
    }
    const total = Number(config.totalBudget.toString());
    const active = Number(config.activePrincipal.toString());
    const maximumTopUp = Math.max(0, total - active - reserved - eligible);
    if (amount > maximumTopUp) {
      throw new BadRequestException(
        `Top-up amount exceeds maximum ${maximumTopUp}`,
      );
    }
    try {
      await this.budgetTransactions.create({
        amount: toDecimal128(amount),
        configId: config.id,
        idempotencyKey,
        investorId,
        sourceSavingsAccountId: sourceAccount.id,
        status: 'PROCESSING',
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        const duplicate = await this.budgetTransactions
          .findOne({ investorId, idempotencyKey })
          .exec();
        if (duplicate && Number(duplicate.amount.toString()) !== amount) {
          throw new ConflictException(
            'Idempotency key was already used with another amount',
          );
        }
        return this.configs.findOne({ investorId }).exec();
      }
      throw error;
    }

    let updated: AutoInvestConfig | null;
    try {
      updated = await this.configs
        .findOneAndUpdate(
          {
            id: config.id,
            activePrincipal: config.activePrincipal,
            eligibleAmount: config.eligibleAmount,
            reservedAmount: config.reservedAmount,
            status: { $ne: 'CANCELLED' },
          },
          { $set: { eligibleAmount: toDecimal128(eligible + amount) } },
          { new: true },
        )
        .exec();
    } catch (error) {
      await this.budgetTransactions
        .deleteOne({ investorId, idempotencyKey })
        .exec();
      throw error;
    }
    if (!updated) {
      await this.budgetTransactions
        .deleteOne({ investorId, idempotencyKey })
        .exec();
      throw new ConflictException(
        'Auto Invest balance changed; retry the top-up',
      );
    }
    await this.budgetTransactions
      .updateOne(
        { investorId, idempotencyKey },
        { $set: { status: 'COMPLETED' } },
      )
      .exec();
    return updated;
  }

  private async changeStatus(
    investorId: string,
    expected: 'ACTIVE' | 'PAUSED',
    next: 'ACTIVE' | 'PAUSED',
  ) {
    const now = new Date();
    const config = await this.configs
      .findOneAndUpdate(
        { investorId, status: expected },
        {
          $set: {
            pausedAt: next === 'PAUSED' ? now : null,
            status: next,
          },
          $inc: { configVersion: 1 },
        },
        { new: true },
      )
      .exec();
    if (!config)
      throw new BadRequestException(`Auto Invest must be ${expected}`);
    return config;
  }

  private validateSetup(input: SetupAutoInvestDto) {
    for (const amount of [
      input.totalBudget,
      input.perLoanAmount,
      input.perBorrowerLimit,
    ]) {
      if (amount % INVESTMENT_POLICY.inMultiplesOf !== 0) {
        throw new BadRequestException(
          'Money values must be multiples of 100000 VND',
        );
      }
    }
    if (
      input.perLoanAmount > input.totalBudget ||
      input.perBorrowerLimit > input.totalBudget
    ) {
      throw new BadRequestException(
        'Investment limits cannot exceed total budget',
      );
    }
    if (input.perBorrowerLimit < input.perLoanAmount) {
      throw new BadRequestException(
        'Borrower limit cannot be below per-loan amount',
      );
    }
    if (input.minInterestRate > input.maxInterestRate) {
      throw new BadRequestException(
        'Minimum interest rate cannot exceed maximum interest rate',
      );
    }
    const sorted = [...input.termRanges].sort(
      (a, b) => a.minMonths - b.minMonths,
    );
    for (let index = 0; index < sorted.length; index += 1) {
      if (sorted[index].minMonths > sorted[index].maxMonths) {
        throw new BadRequestException('Invalid term range');
      }
      if (index > 0 && sorted[index].minMonths <= sorted[index - 1].maxMonths) {
        throw new BadRequestException('Term ranges cannot overlap');
      }
    }
  }

  private isConfigured(config: AutoInvestConfig): boolean {
    const totalBudget = Number(config.totalBudget?.toString() ?? 0);
    const perLoanAmount = Number(config.perLoanAmount?.toString() ?? 0);
    const perBorrowerLimit = Number(config.perBorrowerLimit?.toString() ?? 0);
    return (
      (config.status === 'ACTIVE' || config.status === 'PAUSED') &&
      totalBudget >= INVESTMENT_POLICY.inMultiplesOf &&
      perLoanAmount >= INVESTMENT_POLICY.inMultiplesOf &&
      perBorrowerLimit >= perLoanAmount &&
      Array.isArray(config.termRanges) &&
      config.termRanges.length > 0 &&
      Array.isArray(config.riskLevels) &&
      config.riskLevels.length > 0 &&
      Array.isArray(config.loanProductIds) &&
      config.loanProductIds.length > 0 &&
      typeof config.mandateDocumentHash === 'string' &&
      config.mandateDocumentHash.length === 64 &&
      config.signedAt instanceof Date
    );
  }

  private mandatePayload(
    investorId: string,
    input: SetupAutoInvestDto,
    signedAt: Date,
  ) {
    return {
      autoReinvest: input.autoReinvest,
      investorId,
      loanProductIds: [...new Set(input.loanProductIds)].sort((a, b) => a - b),
      maxInterestRate: input.maxInterestRate,
      minInterestRate: input.minInterestRate,
      perBorrowerLimit: input.perBorrowerLimit,
      perLoanAmount: input.perLoanAmount,
      riskLevels: [...new Set(input.riskLevels)].sort(),
      signedAt,
      termRanges: input.termRanges,
      totalBudget: input.totalBudget,
    };
  }

  private hashMandate(payload: Record<string, unknown>) {
    return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }
}
