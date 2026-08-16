import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { Role } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { LoanService } from './loan.service';
import {
  RejectLoanDto,
  StaffLoanReviewQueryDto,
} from './dto/staff-loan-review.dto';

@ApiBearerAuth()
@ApiTags('Staff Loans')
@StaffOnly()
@Controller({ path: 'staff/loans', version: '1' })
export class StaffLoanController {
  constructor(private readonly service: LoanService) {}

  @Get('review')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  getReviewableLoans(@Query() query: StaffLoanReviewQueryDto) {
    return this.service.getReviewableLoans(query);
  }

  @Get('review/summary')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  getReviewSummary() {
    return this.service.getLoanReviewSummary();
  }

  @Get(':id/review')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  getLoanReviewDetail(@Param('id') loanId: string) {
    return this.service.getLoanReviewDetail(loanId);
  }

  /** Reuses a completed result or starts an idempotent asynchronous retry. */
  @Post(':id/risk-assessment')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  requestRiskAssessment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
  ) {
    return this.service.requestAiRiskAssessment(loanId, user.id);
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
    @Body() reason: RejectLoanDto,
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
