import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { Role } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { LoanService } from './loan.service';

@ApiBearerAuth()
@ApiTags('Staff Loans')
@Controller({ path: 'staff/loans', version: '1' })
export class StaffLoanController {
  constructor(private readonly service: LoanService) {}

  @Get('review')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  getReviewableLoans() {
    return this.service.getReviewableLoans();
  }

  @Post(':id/approve')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  approveLoan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
  ) {
    return this.service.approveLoan(loanId, user.id);
  }

  @Post(':id/reject')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  rejectLoan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
    @Body('reason') reason: string,
  ) {
    return this.service.rejectLoan(loanId, user.id, reason);
  }

  @Post(':id/open-funding')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  openFunding(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
  ) {
    return this.service.openFunding(loanId, user.id);
  }
}
