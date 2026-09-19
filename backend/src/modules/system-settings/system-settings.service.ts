import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import {
  DEFAULT_ASSISTED_REVIEW_THRESHOLD,
  DEFAULT_AUTO_APPROVAL_THRESHOLD,
  DEFAULT_AUTO_APPROVAL_ENABLED,
  DEFAULT_MAX_AUTO_APPROVAL_AMOUNT,
  DEFAULT_AUTO_DISBURSEMENT_ENABLED,
  DEFAULT_AUTO_DISBURSEMENT_THRESHOLD,
  SystemSetting,
  SETTINGS_SECTIONS,
  type SettingsSection,
} from './schemas/system-setting.schema';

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

  async getSection(section: string) {
    const normalized = this.assertSection(section);
    const record = await this.settings.findOne({ section: normalized }).exec();
    if (normalized !== 'loan-risk' && normalized !== 'disbursement') {
      return {
        section: normalized,
        value: record?.value ?? {},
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
    const normalizedValue =
      normalized === 'loan-risk'
        ? this.normalizeLoanRiskValue(value)
        : normalized === 'disbursement'
          ? this.normalizeDisbursementValue(value)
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

  async getAutoApprovalThreshold(): Promise<number> {
    const section = await this.getSection('loan-risk');
    return Number(section.value.autoApprovalThreshold);
  }

  async getLoanRiskPolicy() {
    const section = await this.getSection('loan-risk');
    const value = section.value;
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
      autoDisbursementEnabled:
        this.parseBoolean(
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
