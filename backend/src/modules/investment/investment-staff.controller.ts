import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@common/constants/role.constant';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { InvestmentService } from './investment.service';
import { InvestmentStaffQueryDto } from './dto/investment-staff-query.dto';

@ApiBearerAuth()
@ApiTags('Staff Investments')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Controller({ path: 'staff/investments', version: '1' })
export class InvestmentStaffController {
  constructor(private readonly service: InvestmentService) {}

  @Get()
  @ApiOperation({
    summary: 'Platform-wide investment list with funding progress summary',
  })
  list(@Query() query: InvestmentStaffQueryDto) {
    return this.service.listForStaff(query);
  }
}
