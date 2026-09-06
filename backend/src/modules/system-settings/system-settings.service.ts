import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import {
  DEFAULT_AUTO_APPROVAL_THRESHOLD,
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

  private normalizeLoanRiskValue(value: Record<string, unknown>) {
    const threshold = this.parseThreshold(value.autoApprovalThreshold);
    if (threshold === null || threshold < 0 || threshold > 1) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'autoApprovalThreshold must be between 0 and 1',
      });
    }
    return {
      ...value,
      autoApprovalThreshold: threshold,
    };
  }

  async getSection(section: string) {
    const normalized = this.assertSection(section);
    const record = await this.settings.findOne({ section: normalized }).exec();
    const value =
      normalized === 'loan-risk'
        ? {
            autoApprovalThreshold: record
              ? this.parseThreshold(record.value.autoApprovalThreshold)
              : DEFAULT_AUTO_APPROVAL_THRESHOLD,
          }
        : (record?.value ?? {});
    const storedThreshold =
      normalized === 'loan-risk'
        ? this.parseThreshold(value.autoApprovalThreshold)
        : null;
    return {
      section: normalized,
      value:
        normalized === 'loan-risk' &&
        (storedThreshold === null || storedThreshold < 0 || storedThreshold > 1)
          ? { autoApprovalThreshold: DEFAULT_AUTO_APPROVAL_THRESHOLD }
          : { autoApprovalThreshold: storedThreshold },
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
      normalized === 'loan-risk' ? this.normalizeLoanRiskValue(value) : value;
    const record = await this.settings
      .findOneAndUpdate(
        { section: normalized },
        { $set: { value: normalizedValue, updatedBy: staffId } },
        { new: true, upsert: true, setDefaultsOnInsert: true },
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
}
