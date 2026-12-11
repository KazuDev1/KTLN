import { Body, Controller, Get, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import type { Request } from 'express';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Public } from '@common/decorators/public.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { TurnstileService } from './turnstile.service';
import type {
  TurnstileFailurePolicy,
  TurnstileLanguage,
  TurnstileSize,
  TurnstileTheme,
  TurnstileWidgetMode,
} from './turnstile.types';

class TurnstileEnabledActionsDto {
  @IsOptional()
  @IsBoolean()
  login?: boolean;

  @IsOptional()
  @IsBoolean()
  register?: boolean;

  @IsOptional()
  @IsBoolean()
  forgotPassword?: boolean;

  @IsOptional()
  @IsBoolean()
  sendOtp?: boolean;
}

class UpdateTurnstileSettingsDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  siteKey?: string;

  @IsOptional()
  @IsString()
  secretKey?: string;

  @IsOptional()
  @IsIn(['managed', 'non-interactive', 'invisible'])
  widgetMode?: TurnstileWidgetMode;

  @IsOptional()
  @IsIn(['auto', 'light', 'dark'])
  theme?: TurnstileTheme;

  @IsOptional()
  @IsIn(['normal', 'compact', 'flexible'])
  size?: TurnstileSize;

  @IsOptional()
  @IsIn(['auto', 'vi', 'en'])
  language?: TurnstileLanguage;

  @IsOptional()
  @IsIn(['fail_closed', 'fail_open_on_outage'])
  failurePolicy?: TurnstileFailurePolicy;

  @IsOptional()
  @IsNumber()
  verificationTimeoutMs?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => TurnstileEnabledActionsDto)
  enabledActions?: TurnstileEnabledActionsDto;
}

class TestTurnstileSettingsDto {
  @IsOptional()
  @IsString()
  siteKey?: string;

  @IsOptional()
  @IsString()
  secretKey?: string;

  @IsOptional()
  @IsString()
  token?: string;

  @IsOptional()
  @IsNumber()
  timeoutMs?: number;
}

@ApiTags('Security - Cloudflare Turnstile')
@Controller({ version: '1' })
export class TurnstileController {
  constructor(private readonly turnstile: TurnstileService) {}

  @Public()
  @Get('security/turnstile/config')
  @ApiOperation({
    summary: 'Get public Cloudflare Turnstile widget configuration (no secret)',
  })
  getPublicConfig() {
    return this.turnstile.getPublicConfiguration();
  }

  @ApiBearerAuth()
  @StaffOnly()
  @Roles(Role.ADMIN)
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  @Get('staff/security/turnstile/settings')
  @ApiOperation({
    summary: 'Get admin Cloudflare Turnstile configuration (secret masked)',
  })
  getAdminSettings() {
    return this.turnstile.getConfiguration();
  }

  @ApiBearerAuth()
  @StaffOnly()
  @Roles(Role.ADMIN)
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  @Put('staff/security/turnstile/settings')
  @ApiOperation({
    summary: 'Update Cloudflare Turnstile settings dynamically without restart',
  })
  updateAdminSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdateTurnstileSettingsDto,
  ) {
    return this.turnstile.updateConfiguration(body, user.id);
  }

  @ApiBearerAuth()
  @StaffOnly()
  @Roles(Role.ADMIN)
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  @Post('staff/security/turnstile/test')
  @ApiOperation({
    summary: 'Verify Cloudflare Turnstile configuration against siteverify API',
  })
  testAdminSettings(
    @Body() body: TestTurnstileSettingsDto,
    @Req() request: Request,
  ) {
    return this.turnstile.testConfiguration({
      ...body,
      remoteIp: request.ip,
    });
  }
}
