import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Role } from '@common/constants/role.constant';
import { Permission } from '@common/constants/permission.constant';
import { AnalyticsQueryDto } from './analytics-query.dto';
import { StaffAnalyticsService } from './staff-analytics.service';

@ApiTags('Staff Analytics')
@ApiBearerAuth()
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Permissions(Permission.FINANCIAL_DATA_READ)
@Controller({ path: 'staff/analytics', version: '1' })
export class StaffAnalyticsController {
  constructor(private readonly analytics: StaffAnalyticsService) {}
  @Get('overview') overview(@Query() query: AnalyticsQueryDto) {
    return this.analytics.overview(query);
  }
  @Get('queue') queue(@Query() query: AnalyticsQueryDto) {
    return this.analytics.queue(query);
  }
  @Get('policies')
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  policies() {
    return this.analytics.policyHistory();
  }
}
