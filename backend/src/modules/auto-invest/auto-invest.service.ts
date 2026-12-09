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
import {
  AutoInvestConfigChangeType,
  AutoInvestConfigVersion,
} from './schemas/auto-invest-config-version.schema';

export function calculateEligibleAmountAfterConfigChange(input: {
  activePrincipal: number;
  currentEligibleAmount: number;
  currentTotalBudget: number;
  nextAutoReinvest: boolean;
  nextTotalBudget: number;
  reservedAmount: number;
}): number {
  const isBudgetIncrease = input.nextTotalBudget > input.currentTotalBudget;
  const budgetIncrease = Math.max(
    0,
    input.nextTotalBudget - input.currentTotalBudget,
  );
  const remainingCapacity = Math.max(
    0,
    input.nextTotalBudget - input.activePrincipal - input.reservedAmount,
  );
  if (!isBudgetIncrease) {
    return Math.min(input.currentEligibleAmount, remainingCapacity);
  }
  return input.nextAutoReinvest
    ? remainingCapacity
    : Math.min(input.currentEligibleAmount + budgetIncrease, remainingCapacity);
}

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
    @InjectModel(AutoInvestConfigVersion.name)
    private readonly configVersions: Model<AutoInvestConfigVersion>,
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
          {
            id: config.id,
            $or: [
              { configVersion: { $exists: false } },
              { configVersion: null },
            ],
          },
          { $set: { configVersion } },
        )
        .exec();
    }
    return {
      ...result,
      configVersion,
      loanProductIds: Array.isArray(result.loanProductIds)
        ? result.loanProductIds
        : [],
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
    const mandatePayload = this.mandatePayload(investorId, input);
    const mandateDocumentHash = createHash('sha256')
      .update(JSON.stringify({ ...mandatePayload, signedAt }))
      .digest('hex');

    const config = await this.configs
      .findOneAndUpdate(
        { investorId },
        {
          $set: {
            ...mandatePayload,
            cancelledAt: null,
            eligibleAmount: toDecimal128(input.totalBudget),
            mandateDocumentHash,
            pausedAt: null,
            signedAt,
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
        { returnDocument: 'after', setDefaultsOnInsert: true, upsert: true },
      )
      .exec();
    const version = await this.configVersions.create(
      this.versionPayload(
        config.id,
        1,
        mandatePayload,
        mandateDocumentHash,
        signedAt,
        'INITIAL_MANDATE',
        'PIN_SMART_OTP',
        null,
      ),
    );
    config.currentConfigVersionId = version.id;
    config.currentSignedConfigVersionId = version.id;
    config.configVersion = 1;
    await config.save();
    return config;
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

    const activePrincipal = Number(current.activePrincipal.toString());
    const reservedAmount = Number(current.reservedAmount.toString());
    const eligibleAmount = Number(current.eligibleAmount.toString());
    const currentTotalBudget = Number(current.totalBudget.toString());
    const nextEligibleAmount = calculateEligibleAmountAfterConfigChange({
      activePrincipal,
      currentEligibleAmount: eligibleAmount,
      currentTotalBudget,
      nextAutoReinvest: input.autoReinvest,
      nextTotalBudget: input.totalBudget,
      reservedAmount,
    });
    const changedAt = new Date();
    const mandatePayload = this.mandatePayload(investorId, input);
    const signedMandate = await this.getSignedMandate(current);
    const requiresSignature = this.expandsBeyond(signedMandate, input);
    const expandsCurrent = this.expandsBeyond(current, input);
    const changeType: AutoInvestConfigChangeType = requiresSignature
      ? 'MANDATE_EXPANSION'
      : expandsCurrent
        ? 'RESTORE_WITHIN_MANDATE'
        : 'RESTRICTION';
    const signedAt = requiresSignature ? changedAt : null;
    const mandateDocumentHash = this.hashMandate({
      ...mandatePayload,
      changeType,
      signedAt,
    });
    const nextVersion = input.configVersion + 1;
    const version = await this.configVersions.create(
      this.versionPayload(
        current.id,
        nextVersion,
        mandatePayload,
        mandateDocumentHash,
        signedAt,
        changeType,
        requiresSignature ? 'PIN_SMART_OTP' : 'SESSION',
        current.currentSignedConfigVersionId ??
          current.currentConfigVersionId ??
          null,
      ),
    );
    const updated = await this.configs
      .findOneAndUpdate(
        {
          investorId,
          configVersion: input.configVersion,
          activePrincipal: current.activePrincipal,
          eligibleAmount: current.eligibleAmount,
          reservedAmount: current.reservedAmount,
        },
        {
          $set: {
            ...mandatePayload,
            currentConfigVersionId: version.id,
            ...(requiresSignature
              ? {
                  currentSignedConfigVersionId: version.id,
                  mandateDocumentHash,
                  signedAt,
                }
              : {}),
            maxInterestRate: toDecimal128(input.maxInterestRate, 4),
            minInterestRate: toDecimal128(input.minInterestRate, 4),
            perBorrowerLimit: toDecimal128(input.perBorrowerLimit),
            perLoanAmount: toDecimal128(input.perLoanAmount),
            totalBudget: toDecimal128(input.totalBudget),
            ...(nextEligibleAmount !== eligibleAmount
              ? { eligibleAmount: toDecimal128(nextEligibleAmount) }
              : {}),
          },
          $inc: {
            configVersion: 1,
            ...(requiresSignature ? { mandateVersion: 1 } : {}),
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) {
      await this.configVersions.deleteOne({ id: version.id }).exec();
      throw new ConflictException(
        'Auto Invest configuration changed; reload and try again',
      );
    }
    const result =
      typeof updated.toJSON === 'function' ? updated.toJSON() : updated;
    return {
      ...result,
      changeType,
      requiresSignature,
    };
  }

  async requiresUpdateSignature(
    investorId: string,
    input: UpdateAutoInvestDto,
  ): Promise<boolean> {
    const current = await this.configs.findOne({ investorId }).exec();
    if (!current) {
      throw new NotFoundException('Auto Invest configuration not found');
    }
    if (current.configVersion !== input.configVersion) {
      throw new ConflictException(
        'Auto Invest configuration changed; reload and try again',
      );
    }
    const signedMandate = await this.getSignedMandate(current);
    return this.expandsBeyond(signedMandate, input);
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
      if (existing.status === 'COMPLETED') return config;
      return this.completeTopUp(existing);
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
    let transaction: AutoInvestBudgetTransaction;
    try {
      transaction = await this.budgetTransactions.create({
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
        if (!duplicate) throw error;
        if (duplicate.status === 'COMPLETED') {
          return this.configs.findOne({ investorId }).exec();
        }
        return this.completeTopUp(duplicate);
      }
      throw error;
    }

    return this.completeTopUp(transaction);
  }

  private async completeTopUp(transaction: AutoInvestBudgetTransaction) {
    const amount = Number(transaction.amount.toString());
    const updated = await this.configs
      .findOneAndUpdate(
        {
          id: transaction.configId,
          status: { $ne: 'CANCELLED' },
          appliedTopUpTransactionIds: { $ne: transaction.id },
          $expr: {
            $lte: [
              { $add: ['$eligibleAmount', transaction.amount] },
              {
                $subtract: [
                  '$totalBudget',
                  { $add: ['$activePrincipal', '$reservedAmount'] },
                ],
              },
            ],
          },
        },
        {
          $addToSet: { appliedTopUpTransactionIds: transaction.id },
          $inc: { eligibleAmount: toDecimal128(amount) },
        },
        { returnDocument: 'after' },
      )
      .exec();

    const applied =
      updated ??
      (await this.configs
        .findOne({
          id: transaction.configId,
          appliedTopUpTransactionIds: transaction.id,
        })
        .exec());
    if (!applied) {
      throw new ConflictException(
        'Auto Invest balance changed; retry the top-up',
      );
    }

    await this.budgetTransactions
      .updateOne(
        { id: transaction.id, status: 'PROCESSING' },
        { $set: { status: 'COMPLETED' } },
      )
      .exec();
    return applied;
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
        { returnDocument: 'after' },
      )
      .exec();
    if (!config)
      throw new BadRequestException(`Auto Invest must be ${expected}`);
    return config;
  }

  private validateSetup(
    input: Omit<SetupAutoInvestDto, 'transactionPin' | 'smartOtp'>,
  ) {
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

  private hasExpandedTermRanges(
    currentRanges: { minMonths: number; maxMonths: number }[],
    nextRanges: { minMonths: number; maxMonths: number }[],
  ): boolean {
    const current = [...currentRanges].sort(
      (left, right) => left.minMonths - right.minMonths,
    );
    return nextRanges.some((next) => {
      let firstUncoveredMonth = next.minMonths;
      for (const existing of current) {
        if (existing.maxMonths < firstUncoveredMonth) continue;
        if (existing.minMonths > firstUncoveredMonth) return true;
        firstUncoveredMonth = existing.maxMonths + 1;
        if (firstUncoveredMonth > next.maxMonths) return false;
      }
      return firstUncoveredMonth <= next.maxMonths;
    });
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
    input: Omit<SetupAutoInvestDto, 'transactionPin' | 'smartOtp'>,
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
      termRanges: input.termRanges,
      totalBudget: input.totalBudget,
    };
  }

  private hashMandate(payload: Record<string, unknown>) {
    return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  private versionPayload(
    mandateId: string,
    version: number,
    payload: ReturnType<AutoInvestService['mandatePayload']>,
    mandateDocumentHash: string,
    signedAt: Date | null,
    changeType: AutoInvestConfigChangeType,
    authorizationMethod: 'SESSION' | 'PIN_SMART_OTP',
    parentSignedVersionId: string | null,
  ) {
    return {
      ...payload,
      authorizationMethod,
      changeType,
      mandateDocumentHash,
      mandateId,
      parentSignedVersionId,
      signedAt,
      version,
      totalBudget: toDecimal128(payload.totalBudget),
      perLoanAmount: toDecimal128(payload.perLoanAmount),
      perBorrowerLimit: toDecimal128(payload.perBorrowerLimit),
      minInterestRate: toDecimal128(payload.minInterestRate, 4),
      maxInterestRate: toDecimal128(payload.maxInterestRate, 4),
    };
  }

  private async getSignedMandate(
    current: AutoInvestConfig,
  ): Promise<AutoInvestConfig | AutoInvestConfigVersion> {
    const signedVersionId =
      current.currentSignedConfigVersionId ?? current.currentConfigVersionId;
    if (!signedVersionId) return current;
    const signedVersion = await this.configVersions
      .findOne({ id: signedVersionId })
      .exec();
    return signedVersion ?? current;
  }

  private expandsBeyond(
    reference: AutoInvestConfig | AutoInvestConfigVersion,
    input: UpdateAutoInvestDto,
  ): boolean {
    return (
      input.totalBudget > Number(reference.totalBudget.toString()) ||
      input.perLoanAmount > Number(reference.perLoanAmount.toString()) ||
      input.perBorrowerLimit > Number(reference.perBorrowerLimit.toString()) ||
      input.minInterestRate < Number(reference.minInterestRate.toString()) ||
      input.maxInterestRate > Number(reference.maxInterestRate.toString()) ||
      input.loanProductIds.some(
        (productId) => !reference.loanProductIds.includes(productId),
      ) ||
      input.riskLevels.some(
        (riskLevel) => !reference.riskLevels.includes(riskLevel),
      ) ||
      this.hasExpandedTermRanges(reference.termRanges, input.termRanges) ||
      (!reference.autoReinvest && input.autoReinvest)
    );
  }
}
