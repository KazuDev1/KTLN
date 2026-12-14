import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import {
  SystemSetting,
  SystemSettingSchema,
} from '@modules/system-settings/schemas/system-setting.schema';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CloudflareProviderAdapter } from './adapters/cloudflare-provider.adapter';
import { GeminiProviderAdapter } from './adapters/gemini-provider.adapter';
import { OpenAiCompatibleProviderAdapter } from './adapters/openai-compatible-provider.adapter';
import { ProviderRegistryService } from './adapters/provider-registry.service';
import { AI_ANALYTICS_PROVIDERS } from './ai-analytics.providers';
import { AiConfigMigrationService } from './ai-config-migration.service';
import { AiConfigController } from './ai-config.controller';
import { AiConfigService } from './ai-config.service';
import { AiGatewayService } from './ai-gateway.service';
import { CredentialManagerService } from './credential-manager.service';
import {
  AiCredentialEntity,
  AiCredentialSchema,
} from './schemas/ai-credential.schema';
import { AiModelEntity, AiModelSchema } from './schemas/ai-model.schema';
import {
  AiProviderEntity,
  AiProviderSchema,
} from './schemas/ai-provider.schema';
import {
  AiRoutingRuleEntity,
  AiRoutingRuleSchema,
} from './schemas/ai-routing-rule.schema';
import {
  AiUsageLogEntity,
  AiUsageLogSchema,
} from './schemas/ai-usage-log.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SystemSetting.name, schema: SystemSettingSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: AiProviderEntity.name, schema: AiProviderSchema },
      { name: AiCredentialEntity.name, schema: AiCredentialSchema },
      { name: AiModelEntity.name, schema: AiModelSchema },
      { name: AiRoutingRuleEntity.name, schema: AiRoutingRuleSchema },
      { name: AiUsageLogEntity.name, schema: AiUsageLogSchema },
    ]),
  ],
  controllers: [AiConfigController],
  providers: [
    GeminiProviderAdapter,
    OpenAiCompatibleProviderAdapter,
    CloudflareProviderAdapter,
    ProviderRegistryService,
    CredentialManagerService,
    AiConfigMigrationService,
    AiGatewayService,
    AiConfigService,
    ...AI_ANALYTICS_PROVIDERS,
  ],
  exports: [
    ProviderRegistryService,
    CredentialManagerService,
    AiConfigMigrationService,
    AiGatewayService,
    AiConfigService,
  ],
})
export class AiPlatformModule {}
