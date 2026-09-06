import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@common/constants/role.constant';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { InvestmentService } from './investment.service';
import { InvestmentStaffQueryDto } from './dto/investment-staff-query.dto';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';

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

  @Post(':investmentId/refund')
  refund(
    @CurrentUser() user: AuthenticatedUser,
    @Param('investmentId') investmentId: string,
  ) {
    return this.service.refund(investmentId, user.id);
  }

  @Post(':investmentId/retry-funding')
  retryFunding(
    @CurrentUser() user: AuthenticatedUser,
    @Param('investmentId') investmentId: string,
  ) {
    return this.service.retryFunding(investmentId, user.id);
  }
}
