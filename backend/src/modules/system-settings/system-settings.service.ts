import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import {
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

  async getSection(section: string) {
    const normalized = this.assertSection(section);
    const record = await this.settings.findOne({ section: normalized }).exec();
    return {
      section: normalized,
      value: record?.value ?? {},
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
    const record = await this.settings
      .findOneAndUpdate(
        { section: normalized },
        { $set: { value, updatedBy: staffId } },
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
}
