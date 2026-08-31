import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsObject, MaxLength } from 'class-validator';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { SystemSettingsService } from './system-settings.service';

class SaveSettingsSectionDto {
  @IsObject()
  @MaxLength(20000)
  value!: Record<string, unknown>;
}

@ApiBearerAuth()
@ApiTags('Staff Settings')
@StaffOnly()
@Roles(Role.ADMIN)
@Permissions(Permission.SYSTEM_CONFIG_MANAGE)
@Controller({ path: 'staff/settings', version: '1' })
export class SystemSettingsController {
  constructor(private readonly service: SystemSettingsService) {}

  @Get(':section')
  @ApiOperation({ summary: 'Read one admin portal settings section' })
  getSection(@Param('section') section: string) {
    return this.service.getSection(section);
  }

  @Put(':section')
  @ApiOperation({ summary: 'Persist one admin portal settings section' })
  saveSection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('section') section: string,
    @Body() body: SaveSettingsSectionDto,
  ) {
    return this.service.saveSection(section, body.value, user.id);
  }
}
