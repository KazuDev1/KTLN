import { Injectable } from '@nestjs/common';
import {
  DEFAULT_EARLY_SETTLEMENT_POLICY,
  normalizeEarlySettlementPolicy,
} from '@modules/loan/early-settlement.policy';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { P2P_CREDIT_BANDS } from '@modules/credit-score/policies/credit-score.policy';
import {
  DEFAULT_PLATFORM_FEE_POLICY,
  normalizePlatformFeePolicy,
  type PlatformFeePolicy,
} from '@modules/loan/platform-fee-policy';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import {
  DEFAULT_ASSISTED_REVIEW_THRESHOLD,
  DEFAULT_AUTO_APPROVAL_THRESHOLD,
  DEFAULT_AUTO_APPROVAL_ENABLED,
  DEFAULT_MAX_AUTO_APPROVAL_AMOUNT,
  DEFAULT_AUTO_DISBURSEMENT_ENABLED,
  DEFAULT_AUTO_DISBURSEMENT_THRESHOLD,
  DEFAULT_FUNDING_DURATION_DAYS,
  DEFAULT_ALLOW_FUNDING_EXTENSION,
  SystemSetting,
  SETTINGS_SECTIONS,
  type SettingsSection,
} from './schemas/system-setting.schema';

type ContractSigningPolicy = {
  signingDurationHours: number;
  signingReminderHours: number[];
};

function normalizeContractSigningPolicy(
  value: Record<string, unknown>,
): ContractSigningPolicy {
  const { signingDurationHours: duration, signingReminderHours: reminders } =
    value;
  if (
    typeof duration !== 'number' ||
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > 365 * 24
  ) {
    throw new AppException(ErrorCode.VALIDATION_ERROR, {
      message: 'signingDurationHours must be an integer from 1 to 8760',
    });
  }
  if (
    !Array.isArray(reminders) ||
    reminders.length > 2 ||
    new Set(reminders).size !== reminders.length ||
    reminders.some(
      (hour) => !Number.isInteger(hour) || hour < 1 || hour >= duration,
    )
  ) {
    throw new AppException(ErrorCode.VALIDATION_ERROR, {
      message:
        'Specify up to two distinct whole hours before the signing deadline',
    });
  }
  return {
    signingDurationHours: duration,
    signingReminderHours: [...reminders].sort((a, b) => b - a),
  };
}

@Injectable()
export class SystemSettingsService {
  constructor(
    @InjectModel(SystemSetting.name)
    private readonly settings: Model<SystemSetting>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
  ) {}

  private assertSection(section: string): SettingsSection {
    if (!SETTINGS_SECTIONS.includes(section as SettingsSection)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: `Unknown settings section: ${section}`,
      });
    }
    return section as SettingsSection;
  }

  private parseThreshold(value: unknown): number | null {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : null;
    }
    if (typeof value !== 'string' || value.trim() === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private parseBoolean(value: unknown, fallback: boolean): boolean {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      if (value.trim().toLowerCase() === 'true') return true;
      if (value.trim().toLowerCase() === 'false') return false;
    }
    return fallback;
  }

  private parseOptionalThreshold(value: unknown, field: string): number | null {
    if (value == null || (typeof value === 'string' && value.trim() === '')) {
      return null;
    }
    const parsed = this.parseThreshold(value);
    if (parsed === null) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: `${field} must be a finite number or null`,
      });
    }
    return parsed;
  }

  private normalizeLoanRiskValue(value: Record<string, unknown>) {
    const threshold = this.parseThreshold(value.autoApprovalThreshold);
    if (threshold === null || threshold < 0 || threshold > 1) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'autoApprovalThreshold must be between 0 and 1',
      });
    }
    const assistedReviewThreshold = this.parseOptionalThreshold(
      value.assistedReviewThreshold,
      'assistedReviewThreshold',
    );
    if (
      assistedReviewThreshold !== null &&
      (assistedReviewThreshold < 0 || assistedReviewThreshold > 1)
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'assistedReviewThreshold must be between 0 and 1 or null',
      });
    }
    if (
      assistedReviewThreshold !== null &&
      assistedReviewThreshold < threshold
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message:
          'assistedReviewThreshold must be greater than or equal to autoApprovalThreshold',
      });
    }
    const maxAutoApprovalAmount = this.parseOptionalThreshold(
      value.maxAutoApprovalAmount,
      'maxAutoApprovalAmount',
    );
    if (maxAutoApprovalAmount !== null && maxAutoApprovalAmount <= 0) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'maxAutoApprovalAmount must be greater than 0 or null',
      });
    }
    return {
      ...value,
      autoApprovalThreshold: threshold,
      autoApprovalEnabled: this.parseBoolean(
        value.autoApprovalEnabled,
        DEFAULT_AUTO_APPROVAL_ENABLED,
      ),
      assistedReviewThreshold,
      maxAutoApprovalAmount,
    };
  }

  private normalizeDisbursementValue(value: Record<string, unknown>) {
    const threshold = this.parseThreshold(value.autoDisbursementThreshold);
    if (threshold === null || threshold <= 0) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'autoDisbursementThreshold must be greater than 0',
      });
    }
    return {
      ...value,
      autoDisbursementEnabled: this.parseBoolean(
        value.autoDisbursementEnabled,
        DEFAULT_AUTO_DISBURSEMENT_ENABLED,
      ),
      autoDisbursementThreshold: threshold,
    };
  }

  private normalizeFundingValue(value: Record<string, unknown>) {
    const duration = this.parseThreshold(value.fundingDurationDays);
    if (
      duration === null ||
      !Number.isInteger(duration) ||
      duration < 1 ||
      duration > 365
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'fundingDurationDays must be an integer from 1 to 365',
      });
    }
    return {
      fundingDurationDays: duration,
      allowFundingExtension: this.parseBoolean(
        value.allowFundingExtension,
        DEFAULT_ALLOW_FUNDING_EXTENSION,
      ),
    };
  }

  private normalizeCreditScoreLimitsValue(value: Record<string, unknown>) {
    if (
      !Array.isArray(value.bands) ||
      value.bands.length !== P2P_CREDIT_BANDS.length
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: `bands must contain exactly ${P2P_CREDIT_BANDS.length} score bands`,
      });
    }
    const bands = value.bands.map((candidate: any, index) => {
      const min = Number(candidate?.minimumScore);
      const max = Number(candidate?.maximumScore);
      const maxLoanAmount = Number(candidate?.maxLoanAmount);
      const totalBorrowingLimit = Number(candidate?.totalBorrowingLimit);
      const maxConcurrentLoans = Number(candidate?.maxConcurrentLoans);
      const definition = P2P_CREDIT_BANDS[index];
      if (
        !Number.isInteger(min) ||
        !Number.isInteger(max) ||
        min < 0 ||
        max > 1000 ||
        min > max ||
        !Number.isFinite(maxLoanAmount) ||
        maxLoanAmount < 0 ||
        !Number.isFinite(totalBorrowingLimit) ||
        totalBorrowingLimit < 0 ||
        !Number.isInteger(maxConcurrentLoans) ||
        maxConcurrentLoans < 0
      ) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: `Invalid credit-score limit values for ${definition.rating}`,
        });
      }
      return {
        ...definition,
        minimumScore: min,
        maximumScore: max,
        maxLoanAmount,
        totalBorrowingLimit,
        maxConcurrentLoans,
      };
    });
    const sorted = [...bands].sort((a, b) => a.minimumScore - b.minimumScore);
    for (let index = 1; index < sorted.length; index += 1) {
      if (sorted[index].minimumScore <= sorted[index - 1].maximumScore) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: 'Credit-score bands must not overlap',
        });
      }
    }
    return { bands };
  }

  async getSection(section: string) {
    const normalized = this.assertSection(section);
    const record = await this.settings.findOne({ section: normalized }).exec();
    if (normalized === 'contract-signing') {
      return {
        section: normalized,
        value: normalizeContractSigningPolicy(
          record?.value ?? {
            signingDurationHours: 48,
            signingReminderHours: [24, 6],
          },
        ),
        updatedAt: record?.updatedAt ?? null,
        updatedBy: record?.updatedBy ?? null,
      };
    }
    if (normalized === 'funding') {
      const duration = this.parseThreshold(record?.value?.fundingDurationDays);
      return {
        section: 'funding',
        value: {
          fundingDurationDays:
            duration !== null &&
            Number.isInteger(duration) &&
            duration >= 1 &&
            duration <= 365
              ? duration
              : DEFAULT_FUNDING_DURATION_DAYS,
          allowFundingExtension: this.parseBoolean(
            record?.value?.allowFundingExtension,
            DEFAULT_ALLOW_FUNDING_EXTENSION,
          ),
        },
        updatedAt: record?.updatedAt ?? null,
        updatedBy: record?.updatedBy ?? null,
      };
    }
    if (normalized !== 'loan-risk' && normalized !== 'disbursement') {
      return {
        section: normalized,
        value:
          record?.value ??
          (normalized === 'credit-score-limits'
            ? { bands: P2P_CREDIT_BANDS }
            : normalized === 'platform-fee-policy'
              ? DEFAULT_PLATFORM_FEE_POLICY
              : normalized === 'early-settlement-policy'
                ? DEFAULT_EARLY_SETTLEMENT_POLICY
                : {}),
        updatedAt: record?.updatedAt ?? null,
        updatedBy: record?.updatedBy ?? null,
      };
    }

    if (normalized === 'disbursement') {
      const storedThreshold = this.parseThreshold(
        record?.value?.autoDisbursementThreshold,
      );
      return {
        section: 'disbursement',
        value: {
          autoDisbursementEnabled: this.parseBoolean(
            record?.value?.autoDisbursementEnabled,
            DEFAULT_AUTO_DISBURSEMENT_ENABLED,
          ),
          autoDisbursementThreshold:
            storedThreshold !== null && storedThreshold > 0
              ? storedThreshold
              : DEFAULT_AUTO_DISBURSEMENT_THRESHOLD,
        },
        updatedAt: record?.updatedAt ?? null,
        updatedBy: record?.updatedBy ?? null,
      };
    }

    const storedThreshold = this.parseThreshold(
      record?.value?.autoApprovalThreshold,
    );
    const autoApprovalThreshold =
      storedThreshold === null || storedThreshold < 0 || storedThreshold > 1
        ? DEFAULT_AUTO_APPROVAL_THRESHOLD
        : storedThreshold;
    const storedAssistedThreshold = this.parseThreshold(
      record?.value?.assistedReviewThreshold,
    );
    const assistedReviewThreshold =
      storedAssistedThreshold !== null &&
      storedAssistedThreshold >= autoApprovalThreshold &&
      storedAssistedThreshold <= 1
        ? storedAssistedThreshold
        : DEFAULT_ASSISTED_REVIEW_THRESHOLD;
    const storedMaxAmount = this.parseThreshold(
      record?.value?.maxAutoApprovalAmount,
    );
    const maxAutoApprovalAmount =
      storedMaxAmount !== null && storedMaxAmount > 0
        ? storedMaxAmount
        : DEFAULT_MAX_AUTO_APPROVAL_AMOUNT;
    return {
      section: 'loan-risk',
      value: {
        autoApprovalThreshold,
        autoApprovalEnabled: this.parseBoolean(
          record?.value?.autoApprovalEnabled,
          DEFAULT_AUTO_APPROVAL_ENABLED,
        ),
        assistedReviewThreshold,
        maxAutoApprovalAmount,
      },
      updatedAt: record?.updatedAt ?? null,
      updatedBy: record?.updatedBy ?? null,
    };
  }

  async saveSection(
    section: string,
    value: Record<string, unknown>,
    staffId: string,
  ) {
    const normalized = this.assertSection(section);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Settings value must be a JSON object',
      });
    }
    const previousPlatformPolicy =
      normalized === 'platform-fee-policy' ||
      normalized === 'early-settlement-policy'
        ? await this.settings.findOne({ section: normalized }).exec()
        : null;
    const normalizedValue =
      normalized === 'early-settlement-policy'
        ? normalizeEarlySettlementPolicy(
            value,
            Number(
              previousPlatformPolicy?.value?.policyVersion ??
                DEFAULT_EARLY_SETTLEMENT_POLICY.policyVersion,
            ),
          )
        : normalized === 'loan-risk'
          ? this.normalizeLoanRiskValue(value)
          : normalized === 'disbursement'
            ? this.normalizeDisbursementValue(value)
            : normalized === 'credit-score-limits'
              ? this.normalizeCreditScoreLimitsValue(value)
              : normalized === 'platform-fee-policy'
                ? normalizePlatformFeePolicy(
                    value,
                    previousPlatformPolicy?.value as unknown as
                      PlatformFeePolicy | undefined,
                  )
                : normalized === 'funding'
                  ? this.normalizeFundingValue(value)
                  : normalized === 'contract-signing'
                    ? normalizeContractSigningPolicy(value)
                    : value;
    const record = await this.settings
      .findOneAndUpdate(
        { section: normalized },
        { $set: { value: normalizedValue, updatedBy: staffId } },
        { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
      )
      .exec();

    await this.auditLogs.create({
      action: 'SYSTEM_SETTINGS_UPDATED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: normalized,
      targetType: 'SETTINGS',
      metadata: { section: normalized },
    });

    return {
      section: normalized,
      value: record.value,
      updatedAt: record.updatedAt,
      updatedBy: record.updatedBy,
    };
  }

  async getContractSigningPolicy(): Promise<ContractSigningPolicy> {
    const section = await this.getSection('contract-signing');
    return section.value as ContractSigningPolicy;
  }

  async getFundingPolicy() {
    const section = await this.getSection('funding');
    return section.value as {
      fundingDurationDays: number;
      allowFundingExtension: boolean;
    };
  }

  async getAutoApprovalThreshold(): Promise<number> {
    const section = await this.getSection('loan-risk');
    return Number(
      (section.value as Record<string, unknown>).autoApprovalThreshold,
    );
  }

  async getLoanRiskPolicy() {
    const section = await this.getSection('loan-risk');
    const value = section.value as Record<string, unknown>;
    return {
      autoApprovalEnabled: value.autoApprovalEnabled === true,
      autoApprovalThreshold: Number(value.autoApprovalThreshold),
      assistedReviewThreshold:
        value.assistedReviewThreshold == null
          ? null
          : Number(value.assistedReviewThreshold),
      maxAutoApprovalAmount:
        value.maxAutoApprovalAmount == null
          ? null
          : Number(value.maxAutoApprovalAmount),
      policyVersion: section.updatedAt?.toISOString() ?? 'loan-risk-v1',
    };
  }

  async getDisbursementPolicy() {
    const section = await this.getSection('disbursement');
    const value = section.value as Record<string, unknown>;
    const threshold = this.parseThreshold(value.autoDisbursementThreshold);
    return {
      autoDisbursementEnabled: this.parseBoolean(
        value.autoDisbursementEnabled,
        DEFAULT_AUTO_DISBURSEMENT_ENABLED,
      ),
      autoDisbursementThreshold:
        threshold !== null && threshold > 0
          ? threshold
          : DEFAULT_AUTO_DISBURSEMENT_THRESHOLD,
      policyVersion: section.updatedAt?.toISOString() ?? 'disbursement-v1',
    };
  }
}
