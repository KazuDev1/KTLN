import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import {
  SystemSetting,
  SystemSettingSchema,
} from './schemas/system-setting.schema';
import { SystemSettingsController } from './system-settings.controller';
import { SystemSettingsService } from './system-settings.service';
import { DatabaseMaintenanceService } from './database-maintenance.service';
import { LegalLendingPolicyService } from './legal-lending-policy.service';
import { OverduePolicyService } from './overdue-policy.service';
import { AiAssistantSettingsService } from './ai-assistant-settings.service';
import {
  OverduePolicyVersion,
  OverduePolicyVersionSchema,
} from './schemas/overdue-policy-version.schema';

@Module({
  controllers: [SystemSettingsController],
  exports: [
    SystemSettingsService,
    OverduePolicyService,
    LegalLendingPolicyService,
    AiAssistantSettingsService,
  ],
  imports: [
    MongooseModule.forFeature([
      { name: SystemSetting.name, schema: SystemSettingSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: OverduePolicyVersion.name, schema: OverduePolicyVersionSchema },
    ]),
  ],
  providers: [
    DatabaseMaintenanceService,
    SystemSettingsService,
    LegalLendingPolicyService,
    OverduePolicyService,
    AiAssistantSettingsService,
  ],
})
export class SystemSettingsModule {}
