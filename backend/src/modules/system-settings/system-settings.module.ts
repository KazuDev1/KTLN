import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import { AiPlatformModule } from '@modules/ai-platform/ai-platform.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiAssistantSettingsService } from './ai-assistant-settings.service';
import { DatabaseMaintenanceService } from './database-maintenance.service';
import { GeminiDiagnosticsService } from './gemini-diagnostics.service';
import { GeminiNormalizationService } from './gemini-normalization.service';
import { GeminiUsageService } from './gemini-usage.service';
import { LegalLendingPolicyService } from './legal-lending-policy.service';
import { OverduePolicyService } from './overdue-policy.service';
import {
  OverduePolicyVersion,
  OverduePolicyVersionSchema,
} from './schemas/overdue-policy-version.schema';
import {
  SystemSetting,
  SystemSettingSchema,
} from './schemas/system-setting.schema';
import { SystemSettingsController } from './system-settings.controller';
import { SystemSettingsService } from './system-settings.service';

@Module({
  controllers: [SystemSettingsController],
  exports: [
    SystemSettingsService,
    OverduePolicyService,
    LegalLendingPolicyService,
    AiAssistantSettingsService,
  ],
  imports: [
    AiPlatformModule,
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
    GeminiDiagnosticsService,
    GeminiNormalizationService,
    GeminiUsageService,
  ],
})
export class SystemSettingsModule {}
