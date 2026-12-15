import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import {
  type AiAdapterType,
  type AiAuthType,
  type AiBillingMode,
  type AiCredentialRotationStrategy,
  type AiModelCapabilities,
  type AiModelType,
  type AiProviderConfigMetadata,
  type AiRateLimitConfig,
  type AiTaskKey,
} from './ai-platform.types';
import { AiConfigMigrationService } from './ai-config-migration.service';
import { AiConfigService } from './ai-config.service';

class InitialCredentialDto {
  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  secret?: string;

  @IsOptional()
  @IsString()
  accountId?: string;
}

class UpsertProviderDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsString()
  name!: string;

  @IsIn(['gemini', 'cloudflare', 'openai_compatible'])
  adapterType!: AiAdapterType;

  @IsOptional()
  @IsString()
  baseUrl?: string;

  @IsIn(['api_key', 'bearer', 'custom_header', 'none'])
  authType!: AiAuthType;

  @IsOptional()
  @IsObject()
  customHeaders?: Record<string, string>;

  @IsString()
  defaultModelId!: string;

  @IsOptional()
  @IsNumber()
  priority?: number;

  @IsOptional()
  @IsNumber()
  timeoutMs?: number;

  @IsOptional()
  @IsNumber()
  maxRetries?: number;

  @IsOptional()
  @IsObject()
  rateLimitConfig?: Partial<AiRateLimitConfig>;

  @IsOptional()
  @IsIn(['free', 'paid', 'mixed'])
  billingMode?: AiBillingMode;

  @IsOptional()
  @IsBoolean()
  allowPaidFallback?: boolean;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsObject()
  providerConfig?: AiProviderConfigMetadata;

  @IsOptional()
  @ValidateNested()
  @Type(() => InitialCredentialDto)
  initialCredential?: InitialCredentialDto;
}

class UpdateProviderDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsIn(['gemini', 'cloudflare', 'openai_compatible'])
  adapterType?: AiAdapterType;

  @IsOptional()
  @IsString()
  baseUrl?: string;

  @IsOptional()
  @IsIn(['api_key', 'bearer', 'custom_header', 'none'])
  authType?: AiAuthType;

  @IsOptional()
  @IsObject()
  customHeaders?: Record<string, string>;

  @IsOptional()
  @IsString()
  defaultModelId?: string;

  @IsOptional()
  @IsNumber()
  priority?: number;

  @IsOptional()
  @IsNumber()
  timeoutMs?: number;

  @IsOptional()
  @IsNumber()
  maxRetries?: number;

  @IsOptional()
  @IsObject()
  rateLimitConfig?: Partial<AiRateLimitConfig>;

  @IsOptional()
  @IsIn(['free', 'paid', 'mixed'])
  billingMode?: AiBillingMode;

  @IsOptional()
  @IsBoolean()
  allowPaidFallback?: boolean;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsObject()
  providerConfig?: AiProviderConfigMetadata;
}

class CreateCredentialDto {
  @IsString()
  providerId!: string;

  @IsOptional()
  @IsString()
  label?: string;

  @IsString()
  secret!: string;

  @IsOptional()
  @IsString()
  accountId?: string;

  @IsOptional()
  @IsNumber()
  priority?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

class UpdateCredentialDto {
  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  secret?: string;

  @IsOptional()
  @IsString()
  accountId?: string | null;

  @IsOptional()
  @IsNumber()
  priority?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

class ReorderCredentialsDto {
  @IsString()
  providerId!: string;

  @IsArray()
  @IsString({ each: true })
  orderedIds!: string[];
}

class TestConnectionDto {
  @IsOptional()
  @IsString()
  providerId?: string;

  @IsOptional()
  @IsString()
  credentialId?: string;

  @IsOptional()
  @IsIn(['gemini', 'cloudflare', 'openai_compatible'])
  adapterType?: AiAdapterType;

  @IsOptional()
  @IsString()
  baseUrl?: string;

  @IsOptional()
  @IsIn(['api_key', 'bearer', 'custom_header', 'none'])
  authType?: AiAuthType;

  @IsOptional()
  @IsObject()
  customHeaders?: Record<string, string>;

  @IsOptional()
  @IsString()
  secret?: string;

  @IsOptional()
  @IsString()
  accountId?: string;

  @IsOptional()
  @IsString()
  modelId?: string;

  @IsOptional()
  @IsNumber()
  timeoutMs?: number;
}

class SyncModelsDto {
  @IsOptional()
  @IsString()
  credentialId?: string;
}

class UpsertModelDto {
  @IsString()
  providerId!: string;

  @IsString()
  modelId!: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsIn(['chat', 'reasoning', 'embedding', 'vision'])
  modelType?: AiModelType;

  @IsOptional()
  @IsNumber()
  contextWindow?: number;

  @IsOptional()
  @IsNumber()
  maxOutputTokens?: number;

  @IsOptional()
  @IsNumber()
  defaultTemperature?: number;

  @IsOptional()
  @IsObject()
  capabilities?: Partial<AiModelCapabilities>;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsNumber()
  priority?: number;

  @IsOptional()
  @IsIn(['free', 'paid'])
  billingTier?: 'free' | 'paid';
}

class FallbackTargetDto {
  @IsString()
  providerId!: string;

  @IsString()
  modelId!: string;
}

class UpdateRoutingDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  primaryProviderId?: string;

  @IsOptional()
  @IsString()
  primaryModelId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FallbackTargetDto)
  fallbackTargets?: FallbackTargetDto[];

  @IsOptional()
  @IsIn(['priority', 'round_robin', 'healthy_first'])
  rotationStrategy?: AiCredentialRotationStrategy;

  @IsOptional()
  @IsNumber()
  temperature?: number;

  @IsOptional()
  @IsNumber()
  maxTokens?: number;

  @IsOptional()
  @IsNumber()
  maxOutputChars?: number;

  @IsOptional()
  @IsNumber()
  timeoutMs?: number;

  @IsOptional()
  @IsNumber()
  maxRetries?: number;

  @IsOptional()
  @IsBoolean()
  allowPaidFallback?: boolean;

  @IsOptional()
  @IsString()
  systemPrompt?: string;

  @IsOptional()
  @IsObject()
  requiredCapabilities?: Partial<AiModelCapabilities>;
}

class PreviewRoutingDto {
  @IsOptional()
  @IsString()
  systemPrompt?: string;

  @IsOptional()
  @IsNumber()
  temperature?: number;

  @IsOptional()
  @IsNumber()
  maxTokens?: number;

  @IsOptional()
  @IsNumber()
  timeoutMs?: number;
}

@ApiBearerAuth()
@ApiTags('Staff AI Configuration')
@StaffOnly()
@Roles(Role.ADMIN)
@Permissions(Permission.SYSTEM_CONFIG_MANAGE)
@Controller({ path: 'staff/ai-config', version: '1' })
export class AiConfigController {
  constructor(
    private readonly aiConfig: AiConfigService,
    private readonly migration: AiConfigMigrationService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Read full multi-provider AI Configuration Center state',
  })
  getFullDashboard() {
    return this.aiConfig.getFullDashboard();
  }

  @Get('usage')
  @ApiOperation({
    summary: 'Read aggregated AI usage statistics and invocation logs',
  })
  getUsageAnalytics() {
    return this.aiConfig.getUsageAnalytics();
  }

  @Post('providers')
  @ApiOperation({ summary: 'Create an AI provider' })
  createProvider(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpsertProviderDto,
  ) {
    return this.aiConfig.createProvider(body, user.id);
  }

  @Put('providers/:id')
  @ApiOperation({ summary: 'Update an AI provider' })
  updateProvider(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UpdateProviderDto,
  ) {
    return this.aiConfig.updateProvider(id, body, user.id);
  }

  @Delete('providers/:id')
  @ApiOperation({ summary: 'Delete an AI provider and its credentials/models' })
  deleteProvider(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.aiConfig.deleteProvider(id, user.id);
  }

  @Post('providers/:id/test')
  @ApiOperation({ summary: 'Test live connection for an AI provider' })
  testProvider(@Param('id') id: string, @Body() body: TestConnectionDto) {
    return this.aiConfig.testConnection({ ...body, providerId: id });
  }

  @Post('providers/:id/models/sync')
  @ApiOperation({ summary: 'Sync supported models from provider API' })
  syncModels(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: SyncModelsDto,
  ) {
    return this.aiConfig.syncProviderModels(id, body?.credentialId, user.id);
  }

  @Post('credentials')
  @ApiOperation({ summary: 'Add an encrypted API key / token credential' })
  createCredential(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateCredentialDto,
  ) {
    return this.aiConfig.createCredential(body, user.id);
  }

  @Put('credentials/reorder')
  @ApiOperation({ summary: 'Reorder credential priorities within a provider' })
  reorderCredentials(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: ReorderCredentialsDto,
  ) {
    return this.aiConfig.reorderCredentials(
      body.providerId,
      body.orderedIds,
      user.id,
    );
  }

  @Put('credentials/:id')
  @ApiOperation({ summary: 'Update or rotate an AI credential' })
  updateCredential(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UpdateCredentialDto,
  ) {
    return this.aiConfig.updateCredential(id, body, user.id);
  }

  @Delete('credentials/provider/:providerId')
  @ApiOperation({ summary: 'Delete all credentials for a provider' })
  deleteProviderCredentials(
    @CurrentUser() user: AuthenticatedUser,
    @Param('providerId') providerId: string,
  ) {
    return this.aiConfig.deleteProviderCredentials(providerId, user.id);
  }

  @Delete('credentials/:id')
  @ApiOperation({ summary: 'Delete an AI credential' })
  deleteCredential(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.aiConfig.deleteCredential(id, user.id);
  }

  @Post('credentials/test-inline')
  @ApiOperation({
    summary: 'Test unsaved inline provider credential configuration',
  })
  testInlineCredential(@Body() body: TestConnectionDto) {
    return this.aiConfig.testConnection(body);
  }

  @Post('credentials/:id/test')
  @ApiOperation({ summary: 'Test a saved AI credential against its provider' })
  testSavedCredential(
    @Param('id') id: string,
    @Body() body: TestConnectionDto,
  ) {
    return this.aiConfig.testConnection({ ...body, credentialId: id });
  }

  @Post('credentials/export')
  @ApiOperation({ summary: 'Export decrypted AI credentials for admin backup' })
  exportCredentials(@CurrentUser() user: AuthenticatedUser) {
    return this.aiConfig.exportCredentialsBackup(user.id);
  }

  @Post('models')
  @ApiOperation({ summary: 'Add or update a provider model manually' })
  createModel(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpsertModelDto,
  ) {
    return this.aiConfig.upsertModel(body, user.id);
  }

  @Put('models/:id')
  @ApiOperation({ summary: 'Update a model entry' })
  updateModel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UpsertModelDto,
  ) {
    return this.aiConfig.upsertModel({ ...body, id }, user.id);
  }

  @Delete('models/:id')
  @ApiOperation({ summary: 'Delete a model entry' })
  deleteModel(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.aiConfig.deleteModel(id, user.id);
  }

  @Put('routing/:taskKey')
  @ApiOperation({
    summary: 'Update routing and fallback rules for an AI business task',
  })
  updateRouting(
    @CurrentUser() user: AuthenticatedUser,
    @Param('taskKey') taskKey: AiTaskKey,
    @Body() body: UpdateRoutingDto,
  ) {
    return this.aiConfig.updateRoutingRule(taskKey, body, user.id);
  }

  @Post('routing/:taskKey/preview')
  @ApiOperation({
    summary: 'Preview sample output through active routing chain',
  })
  previewRouting(
    @Param('taskKey') taskKey: AiTaskKey,
    @Body() body: PreviewRoutingDto,
  ) {
    return this.aiConfig.previewRoutingRule(taskKey, body);
  }

  @Post('migration/run')
  @ApiOperation({
    summary: 'Run idempotent Gemini v1 -> Multi-Provider v2 migration',
  })
  runMigration() {
    return this.migration.migrateUp({ force: true });
  }

  @Post('migration/rollback')
  @ApiOperation({
    summary: 'Rollback Multi-Provider AI tables safely to legacy settings',
  })
  rollbackMigration(@CurrentUser() user: AuthenticatedUser) {
    return this.migration.rollbackToLegacy(user.id);
  }
}
