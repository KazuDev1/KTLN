import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'crypto';
import { Model } from 'mongoose';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { toDecimal128 } from '@common/utils/decimal.util';
import { generateReferenceCode } from '@common/utils/id-generator';
import { SmartOtpCredential } from '@modules/auth/schemas/smart-otp-credential.schema';
import { BankingService } from '@modules/banking/banking.service';
import { INVESTMENT_POLICY } from '@modules/investment/investment.policy';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import {
  SetupAutoInvestDto,
  UpdateAutoInvestDto,
} from './dto/setup-auto-invest.dto';
import { AutoInvestConfig } from './schemas/auto-invest-config.schema';
import {
  AutoInvestConfigChangeType,
  AutoInvestConfigVersion,
} from './schemas/auto-invest-config-version.schema';
import { AutoInvestExecution } from './schemas/auto-invest-execution.schema';

@Injectable()
export class AutoInvestService {
  constructor(
    @InjectModel(AutoInvestConfig.name)
    private readonly configs: Model<AutoInvestConfig>,
    @InjectModel(AutoInvestExecution.name)
    private readonly executions: Model<AutoInvestExecution>,
    private readonly banking: BankingService,
    @InjectModel(AutoInvestConfigVersion.name)
    private readonly configVersions: Model<AutoInvestConfigVersion>,
    @Optional()
    @InjectModel(User.name)
    private readonly users?: Model<User>,
    @Optional()
    @InjectModel(SmartOtpCredential.name)
    private readonly smartOtpCredentials?: Model<SmartOtpCredential>,
    @Optional()
    @InjectModel(Loan.name)
    private readonly loans?: Model<Loan>,
  ) {}

  async get(investorId: string) {
    const config = await this.configs.findOne({ investorId }).exec();
    if (
      !config ||
      config.status === 'CANCELLED' ||
      !this.isConfigured(config)
    ) {
      return null;
    }
    const [matchedLoansCount, signedMandateDoc] = await Promise.all([
      this.executions.countDocuments({
        configId: config.id,
        status: 'COMPLETED',
      }),
      this.getSignedMandate(config),
    ]);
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
    const totalBudget = Number(config.totalBudget?.toString() ?? 0);
    const activePrincipal = Number(config.activePrincipal?.toString() ?? 0);
    const reservedAmount = Number(config.reservedAmount?.toString() ?? 0);
    return {
      ...result,
      configVersion,
      loanProductIds: Array.isArray(result.loanProductIds)
        ? result.loanProductIds
        : [],
      matchedLoansCount,
      remainingBudget: Math.max(
        0,
        totalBudget - activePrincipal - reservedAmount,
      ),
      riskLevels: Array.isArray(result.riskLevels) ? result.riskLevels : [],
      signedMandate: {
        loanProductIds: Array.isArray(signedMandateDoc.loanProductIds)
          ? signedMandateDoc.loanProductIds
          : [],
        maxInterestRate: Number(signedMandateDoc.maxInterestRate.toString()),
        minInterestRate: Number(signedMandateDoc.minInterestRate.toString()),
        perBorrowerLimit: Number(signedMandateDoc.perBorrowerLimit.toString()),
        perLoanAmount: Number(signedMandateDoc.perLoanAmount.toString()),
        riskLevels: Array.isArray(signedMandateDoc.riskLevels)
          ? signedMandateDoc.riskLevels
          : [],
        termRanges: Array.isArray(signedMandateDoc.termRanges)
          ? signedMandateDoc.termRanges.map((r) => ({
              minMonths: r.minMonths,
              maxMonths: r.maxMonths,
            }))
          : [],
        totalBudget: Number(signedMandateDoc.totalBudget.toString()),
      },
      termRanges: Array.isArray(result.termRanges) ? result.termRanges : [],
    };
  }

  async listMyExecutions(investorId: string) {
    const rows = await this.executions
      .find({ investorId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean()
      .exec();
    const loanIds = [...new Set(rows.map((row) => row.loanId))];
    const loanDocs =
      loanIds.length && this.loans
        ? await this.loans
            .find({ id: { $in: loanIds } })
            .select(
              'id referenceCode purpose annualInterestRate termMonths -_id',
            )
            .lean()
            .exec()
        : [];
    const loanMap = new Map(loanDocs.map((loan) => [loan.id, loan]));
    return rows.map((row) => {
      const loan = loanMap.get(row.loanId);
      return {
        amount: Number(row.amount?.toString?.() ?? 0),
        createdAt: row.createdAt,
        failureCode: row.failureCode ?? null,
        id: row.id,
        investmentId: row.investmentId ?? null,
        loanAnnualInterestRate: loan
          ? Number(loan.annualInterestRate?.toString?.() ?? 0)
          : null,
        loanId: row.loanId,
        loanPurpose: loan?.purpose ?? null,
        loanReferenceCode: loan?.referenceCode ?? null,
        loanTermMonths: loan?.termMonths ?? null,
        status: row.status,
      };
    });
  }

  async setup(
    investorId: string,
    input: SetupAutoInvestDto,
    smartOtpVerificationReference?: string,
  ) {
    this.validateSetup(input);
    const existing = await this.configs.findOne({ investorId }).exec();
    if (
      existing &&
      existing.status !== 'CANCELLED' &&
      this.isConfigured(existing)
    ) {
      throw new ConflictException('Auto Invest is already configured');
    }
    const existingCommitted = existing
      ? Number(existing.activePrincipal?.toString() ?? 0) +
        Number(existing.reservedAmount?.toString() ?? 0)
      : 0;
    if (existing && existing.status !== 'CANCELLED' && existingCommitted > 0) {
      throw new ConflictException(
        'Incomplete Auto Invest configuration still has committed investments',
      );
    }
    if (existing && input.totalBudget < existingCommitted) {
      throw new BadRequestException(
        `Total budget cannot be below committed amount ${existingCommitted}`,
      );
    }

    const sourceSavingsAccountId = await this.resolveActiveSourceAccountId(
      investorId,
      input.sourceSavingsAccountId,
    );
    const signedAt = new Date();
    const mandateCode =
      existing && existing.status === 'CANCELLED'
        ? generateReferenceCode('AUT')
        : (existing?.mandateCode ?? generateReferenceCode('AUT'));
    const nextConfigVersion = (existing?.configVersion ?? 0) + 1;
    const mandatePayload = this.mandatePayload(
      investorId,
      input,
      sourceSavingsAccountId,
    );
    const mandateDocumentHash = this.hashMandate({
      ...mandatePayload,
      changeType: 'INITIAL_MANDATE',
      mandateCode,
      signedAt: signedAt.toISOString(),
      smartOtpVerificationReference: smartOtpVerificationReference ?? null,
      version: nextConfigVersion,
    });

    const config = await this.configs
      .findOneAndUpdate(
        { investorId },
        {
          $set: {
            ...mandatePayload,
            cancelledAt: null,
            mandateCode,
            mandateDocumentHash,
            pausedAt: null,
            signedAt,
            smartOtpVerificationReference:
              smartOtpVerificationReference ?? null,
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
        nextConfigVersion,
        mandatePayload,
        mandateDocumentHash,
        signedAt,
        'INITIAL_MANDATE',
        'PIN_SMART_OTP',
        null,
        smartOtpVerificationReference ?? null,
      ),
    );
    config.currentConfigVersionId = version.id;
    config.currentSignedConfigVersionId = version.id;
    config.configVersion = nextConfigVersion;
    await config.save();
    return config;
  }

  /**
   * Validate all deterministic mandate rules and security prerequisites before
   * the controller consumes the one-time transaction credentials.
   */
  async validateForSigning(
    investorId: string,
    input: SetupAutoInvestDto | UpdateAutoInvestDto,
  ) {
    this.validateSetup(input);
    await this.assertSecurityPrerequisites(investorId);
    await this.resolveActiveSourceAccountId(
      investorId,
      input.sourceSavingsAccountId,
    );

    if (!('configVersion' in input)) {
      const existing = await this.configs.findOne({ investorId }).exec();
      if (
        existing &&
        existing.status !== 'CANCELLED' &&
        this.isConfigured(existing)
      ) {
        throw new ConflictException('Auto Invest is already configured');
      }
      const existingCommitted = existing
        ? Number(existing.activePrincipal?.toString() ?? 0) +
          Number(existing.reservedAmount?.toString() ?? 0)
        : 0;
      if (
        existing &&
        existing.status !== 'CANCELLED' &&
        existingCommitted > 0
      ) {
        throw new ConflictException(
          'Incomplete Auto Invest configuration still has committed investments',
        );
      }
      if (existing && input.totalBudget < existingCommitted) {
        throw new BadRequestException(
          `Total budget cannot be below committed amount ${existingCommitted}`,
        );
      }
      return;
    }

    const current = await this.configs.findOne({ investorId }).exec();
    if (!current || current.status === 'CANCELLED') {
      throw new NotFoundException('Auto Invest configuration not found');
    }
    if (current.configVersion !== input.configVersion) {
      throw new ConflictException(
        'Auto Invest configuration changed; reload and try again',
      );
    }

    const committed =
      Number(current.activePrincipal.toString()) +
      Number(current.reservedAmount.toString());
    if (input.totalBudget < committed) {
      throw new BadRequestException(
        `Total budget cannot be below committed amount ${committed}`,
      );
    }
  }

  async pause(investorId: string) {
    return this.changeStatus(investorId, 'ACTIVE', 'PAUSED');
  }

  async update(
    investorId: string,
    input: UpdateAutoInvestDto,
    smartOtpVerificationReference?: string,
  ) {
    this.validateSetup(input);
    const current = await this.configs.findOne({ investorId }).exec();
    if (!current || current.status === 'CANCELLED') {
      throw new NotFoundException('Auto Invest configuration not found');
    }
    if (current.configVersion !== input.configVersion) {
      throw new ConflictException(
        'Auto Invest configuration changed; reload and try again',
      );
    }
    const committed =
      Number(current.activePrincipal.toString()) +
      Number(current.reservedAmount.toString());
    if (input.totalBudget < committed) {
      throw new BadRequestException(
        `Total budget cannot be below committed amount ${committed}`,
      );
    }

    const sourceSavingsAccountId = await this.resolveActiveSourceAccountId(
      investorId,
      input.sourceSavingsAccountId ??
        current.sourceSavingsAccountId ??
        undefined,
    );
    const changedAt = new Date();
    const mandatePayload = this.mandatePayload(
      investorId,
      input,
      sourceSavingsAccountId,
    );
    const signedMandate = await this.getSignedMandate(current);
    const requiresSignature = this.expandsBeyond(signedMandate, input);
    const expandsCurrent = this.expandsBeyond(current, input);
    const changeType: AutoInvestConfigChangeType = requiresSignature
      ? 'MANDATE_EXPANSION'
      : expandsCurrent
        ? 'RESTORE_WITHIN_MANDATE'
        : 'RESTRICTION';
    const signedAt = requiresSignature ? changedAt : null;
    const verificationRef = requiresSignature
      ? (smartOtpVerificationReference ?? null)
      : null;
    const nextVersion = input.configVersion + 1;
    const mandateDocumentHash = this.hashMandate({
      ...mandatePayload,
      changeType,
      mandateCode: current.mandateCode,
      signedAt: signedAt ? signedAt.toISOString() : null,
      smartOtpVerificationReference: verificationRef,
      version: nextVersion,
    });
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
        verificationRef,
      ),
    );
    const updated = await this.configs
      .findOneAndUpdate(
        {
          investorId,
          status: { $ne: 'CANCELLED' },
          configVersion: input.configVersion,
          activePrincipal: current.activePrincipal,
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
                  smartOtpVerificationReference: verificationRef,
                }
              : {}),
            maxInterestRate: toDecimal128(input.maxInterestRate, 4),
            minInterestRate: toDecimal128(input.minInterestRate, 4),
            perBorrowerLimit: toDecimal128(input.perBorrowerLimit),
            perLoanAmount: toDecimal128(input.perLoanAmount),
            totalBudget: toDecimal128(input.totalBudget),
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
    if (!current || current.status === 'CANCELLED') {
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

  async cancel(investorId: string) {
    const current = await this.configs
      .findOne({ investorId, status: { $in: ['ACTIVE', 'PAUSED'] } })
      .exec();
    if (!current) {
      throw new NotFoundException('Auto Invest configuration not found');
    }
    const updated = await this.configs
      .findOneAndUpdate(
        {
          investorId,
          status: { $in: ['ACTIVE', 'PAUSED'] },
          $expr: { $eq: ['$reservedAmount', toDecimal128(0)] },
        },
        {
          $set: {
            cancelledAt: new Date(),
            pausedAt: null,
            status: 'CANCELLED',
          },
          $inc: { configVersion: 1 },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) {
      throw new ConflictException(
        'Cannot cancel Auto Invest while orders are being matched',
      );
    }
    return updated;
  }

  private async assertSecurityPrerequisites(investorId: string) {
    if (this.users) {
      const investor = await this.users
        .findOne({ id: investorId })
        .select('+transactionPinHash ekycStatus')
        .exec();
      if (!investor) throw new AppException(ErrorCode.USER_NOT_FOUND);
      if (investor.ekycStatus !== 'APPROVED') {
        throw new AppException(ErrorCode.EKYC_NOT_APPROVED);
      }
      if (!investor.transactionPinHash) {
        throw new AppException(
          ErrorCode.INVESTMENT_SECURITY_PREREQUISITES_MISSING,
          { message: 'Transaction PIN chưa được thiết lập' },
        );
      }
    }
    if (this.smartOtpCredentials) {
      const smartOtpCred = await this.smartOtpCredentials
        .findOne({ userId: investorId })
        .select('status')
        .exec();
      if (!smartOtpCred || smartOtpCred.status !== 'ACTIVE') {
        throw new AppException(
          ErrorCode.INVESTMENT_SECURITY_PREREQUISITES_MISSING,
          { message: 'Smart OTP chưa được kích hoạt' },
        );
      }
    }
  }

  private async resolveActiveSourceAccountId(
    investorId: string,
    requestedAccountId?: string,
  ): Promise<string> {
    const accounts = await this.banking.listAccounts(investorId);
    const sourceAccount = requestedAccountId
      ? accounts.accounts.find((account) => account.id === requestedAccountId)
      : (accounts.accounts.find((account) => account.isDefault) ??
        accounts.accounts[0]);
    if (!sourceAccount || sourceAccount.status.toUpperCase() !== 'ACTIVE') {
      throw new BadRequestException(
        'A valid active source savings account is required',
      );
    }
    return sourceAccount.id;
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
    sourceSavingsAccountId: string,
  ) {
    return {
      investorId,
      loanProductIds: [...new Set(input.loanProductIds)].sort((a, b) => a - b),
      maxInterestRate: input.maxInterestRate,
      minInterestRate: input.minInterestRate,
      perBorrowerLimit: input.perBorrowerLimit,
      perLoanAmount: input.perLoanAmount,
      riskLevels: [...new Set(input.riskLevels)].sort(),
      sourceSavingsAccountId,
      termRanges: [...input.termRanges]
        .map((r) => ({ minMonths: r.minMonths, maxMonths: r.maxMonths }))
        .sort((a, b) => a.minMonths - b.minMonths),
      totalBudget: input.totalBudget,
    };
  }

  private hashMandate(payload: Record<string, unknown>) {
    const ordered = Object.keys(payload)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = payload[key];
        return acc;
      }, {});
    return createHash('sha256').update(JSON.stringify(ordered)).digest('hex');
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
    smartOtpVerificationReference: string | null,
  ) {
    return {
      ...payload,
      authorizationMethod,
      changeType,
      mandateDocumentHash,
      mandateId,
      parentSignedVersionId,
      signedAt,
      smartOtpVerificationReference,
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
      this.hasExpandedTermRanges(reference.termRanges, input.termRanges)
    );
  }
}
