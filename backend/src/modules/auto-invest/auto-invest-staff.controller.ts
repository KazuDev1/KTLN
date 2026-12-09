import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { AutoInvestStaffService } from './auto-invest-staff.service';
import {
  AutoInvestExecutionStaffQueryDto,
  AutoInvestStaffQueryDto,
} from './dto/auto-invest-staff-query.dto';

@ApiBearerAuth()
@ApiTags('Staff Auto Invest')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Controller({ path: 'staff/auto-invest', version: '1' })
export class AutoInvestStaffController {
  constructor(private readonly service: AutoInvestStaffService) {}

  @Get()
  @Permissions(Permission.FINANCIAL_DATA_READ)
  @ApiOperation({
    summary: 'List investor auto-invest configurations for admin oversight',
  })
  listConfigs(@Query() query: AutoInvestStaffQueryDto) {
    return this.service.listConfigsForStaff(query);
  }

  @Get('executions')
  @Permissions(Permission.FINANCIAL_DATA_READ)
  @ApiOperation({
    summary: 'List auto-invest matching execution history for admin oversight',
  })
  listExecutions(@Query() query: AutoInvestExecutionStaffQueryDto) {
    return this.service.listExecutionsForStaff(query);
  }
}
