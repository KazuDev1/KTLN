import { DatabaseModule } from '@infra/database/database.module';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import { AiPlatformModule } from '@modules/ai-platform/ai-platform.module';
import { ContractModule } from '@modules/contract/contract.module';
import {
  Contract,
  ContractSchema,
} from '@modules/contract/schemas/contract.schema';
import { EkycModule } from '@modules/ekyc/ekyc.module';
import {
  EkycProfile,
  EkycProfileSchema,
} from '@modules/ekyc/schemas/ekyc-profile.schema';
import { LoanModule } from '@modules/loan/loan.module';
import { Loan, LoanSchema } from '@modules/loan/schemas/loan.schema';
import { StaffAnalyticsService } from '@modules/staff/analytics/staff-analytics.service';
import { SystemSettingsModule } from '@modules/system-settings/system-settings.module';
import { User, UserSchema } from '@modules/users/schemas/user.schema';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ANALYTICS_PROVIDERS } from '../staff/analytics/analytics.providers';
import { AiAssistantChatController } from './ai-copilot-chat.controller';
import { AiAssistantChatService } from './ai-copilot-chat.service';
import { CopilotInsightsService } from './ai-copilot-insights.service';
import { CopilotKnowledgeService } from './ai-copilot-knowledge.service';
import { AiCopilotToolsService } from './ai-copilot-tools.service';
import { COPILOT_PROVIDERS } from './copilot.providers';

@Module({
  controllers: [AiAssistantChatController],
  imports: [
    DatabaseModule,
    AiPlatformModule,
    SystemSettingsModule,
    LoanModule,
    EkycModule,
    ContractModule,
    MongooseModule.forFeature([
      { name: Loan.name, schema: LoanSchema },
      { name: EkycProfile.name, schema: EkycProfileSchema },
      { name: Contract.name, schema: ContractSchema },
      { name: User.name, schema: UserSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
    ]),
  ],
  providers: [
    StaffAnalyticsService,
    ...ANALYTICS_PROVIDERS,
    CopilotKnowledgeService,
    CopilotInsightsService,
    AiCopilotToolsService,
    ...COPILOT_PROVIDERS,
    AiAssistantChatService,
  ],
  exports: [AiAssistantChatService, AiCopilotToolsService],
})
export class AiCopilotModule {}
