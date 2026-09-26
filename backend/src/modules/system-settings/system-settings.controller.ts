import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsObject, IsString } from 'class-validator';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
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

  @Get(':section')
  @ApiOperation({ summary: 'Read one admin portal settings section' })
  getSection(@Param('section') section: string) {
    if (section === 'overdue') {
      return this.overduePolicy.getOverdueSettingsSection();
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
    return this.service.saveSection(section, body.value, user.id);
  }
}
