import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsNumber, IsObject, IsOptional, IsString } from 'class-validator';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AiAssistantSettingsService } from './ai-assistant-settings.service';
import { DatabaseMaintenanceService } from './database-maintenance.service';
import { OverduePolicyService } from './overdue-policy.service';
import { SystemSettingsService } from './system-settings.service';

class SaveSettingsSectionDto {
  @IsObject()
  value!: Record<string, unknown>;
}

class ResetLocalDatabaseDto {
  @IsString()
  confirmation!: string;
}

class TestAiAssistantKeyDto {
  @IsOptional()
  @IsString()
  keyId?: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsNumber()
  timeoutMs?: number;
}

class PreviewAiAssistantPromptDto {
  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsNumber()
  timeoutMs?: number;

  @IsOptional()
  @IsString()
  systemPrompt?: string;

  @IsOptional()
  @IsNumber()
  temperature?: number;

  @IsOptional()
  @IsNumber()
  maxOutputChars?: number;

  @IsOptional()
  @IsNumber()
  maxOutputTokens?: number;
}

@ApiBearerAuth()
@ApiTags('Staff Settings')
@StaffOnly()
@Roles(Role.ADMIN)
@Permissions(Permission.SYSTEM_CONFIG_MANAGE)
@Controller({ path: 'staff/settings', version: '1' })
export class SystemSettingsController {
  constructor(
    private readonly service: SystemSettingsService,
    private readonly databaseMaintenance: DatabaseMaintenanceService,
    private readonly overduePolicy: OverduePolicyService,
    private readonly aiAssistantSettings: AiAssistantSettingsService,
  ) {}

  @Post('reset-local-database')
  @ApiOperation({ summary: 'Reset local application data (development only)' })
  resetLocalDatabase(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: ResetLocalDatabaseDto,
  ) {
    return this.databaseMaintenance.resetLocalDatabase(
      body.confirmation,
      user.id,
    );
  }

  @Post('ai-assistant/test')
  @ApiOperation({ summary: 'Test connectivity of a Gemini API key' })
  testAiAssistantKey(@Body() body: TestAiAssistantKeyDto) {
    return this.aiAssistantSettings.testApiKey(body);
  }

  @Post('ai-assistant/models')
  @ApiOperation({ summary: 'Discover Gemini models supported by an API key' })
  listAiAssistantModels(@Body() body: TestAiAssistantKeyDto) {
    return this.aiAssistantSettings.listAvailableModels(body);
  }

  @Post('ai-assistant/export')
  @ApiOperation({
    summary: 'Export decrypted Gemini API keys for backup (admin only)',
  })
  exportAiAssistantKeys(@CurrentUser() user: AuthenticatedUser) {
    return this.aiAssistantSettings.exportKeysForBackup(user.id);
  }

  @Post('ai-assistant/preview')
  @ApiOperation({
    summary:
      'Preview Gemini recommendation output using current prompt and constraints',
  })
  previewAiAssistantPrompt(@Body() body: PreviewAiAssistantPromptDto) {
    return this.aiAssistantSettings.previewPrompt(body);
  }

  @Get(':section')
  @ApiOperation({ summary: 'Read one admin portal settings section' })
  getSection(@Param('section') section: string) {
    if (section === 'overdue') {
      return this.overduePolicy.getOverdueSettingsSection();
    }
    if (section === 'ai-assistant') {
      return this.aiAssistantSettings.getPublicSettings();
    }
    return this.service.getSection(section);
  }

  @Put(':section')
  @ApiOperation({ summary: 'Persist one admin portal settings section' })
  saveSection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('section') section: string,
    @Body() body: SaveSettingsSectionDto,
  ) {
    if (section === 'overdue') {
      return this.overduePolicy.saveOverdueSettingsSection(body.value, user.id);
    }
    if (section === 'ai-assistant') {
      return this.aiAssistantSettings.saveSettings(body.value, user.id);
    }
    return this.service.saveSection(section, body.value, user.id);
  }
}
