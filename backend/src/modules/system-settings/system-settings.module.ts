import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiPlatformModule } from '@modules/ai-platform/ai-platform.module';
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
import { AiAssistantChatController } from './ai-assistant-chat.controller';
import { AiAssistantChatService } from './ai-assistant-chat.service';
import {
  OverduePolicyVersion,
  OverduePolicyVersionSchema,
} from './schemas/overdue-policy-version.schema';

@Module({
  controllers: [SystemSettingsController, AiAssistantChatController],
  exports: [
    SystemSettingsService,
    OverduePolicyService,
    LegalLendingPolicyService,
    AiAssistantSettingsService,
    AiAssistantChatService,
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
    AiAssistantChatService,
  ],
})
export class SystemSettingsModule {}
