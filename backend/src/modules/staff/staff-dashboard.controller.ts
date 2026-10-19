import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { Role } from '@common/constants/role.constant';
import { Permission } from '@common/constants/permission.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { StaffDashboardService } from './staff-dashboard.service';
import { StaffDashboardResponseDto } from './dto/staff-dashboard.dto';

@ApiBearerAuth()
@ApiTags('Staff Dashboard')
@StaffOnly()
@Permissions(Permission.FINANCIAL_DATA_READ)
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Controller({ path: 'staff/dashboard', version: '1' })
export class StaffDashboardController {
  constructor(private readonly dashboardService: StaffDashboardService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Get dashboard summary metrics' })
  getDashboardSummary(
    @Query('days') days?: string,
  ): Promise<StaffDashboardResponseDto> {
    return this.dashboardService.getDashboardSummary(days === '7' ? 7 : 30);
  }
}
