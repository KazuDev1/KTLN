import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsObject } from 'class-validator';
import { Permission } from '@common/constants/permission.constant';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { Role } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { LoanService } from './loan.service';
import {
  RejectLoanDto,
  StaffLoanReviewQueryDto,
} from './dto/staff-loan-review.dto';

class SaveAutoApprovalSettingsDto {
  @IsObject()
  value!: Record<string, unknown>;
}

@ApiBearerAuth()
@ApiTags('Staff Loans')
@StaffOnly()
@Controller({ path: 'staff/loans', version: '1' })
export class StaffLoanController {
  constructor(private readonly service: LoanService) {}

  @Put('auto-approval-settings')
  @Roles(Role.ADMIN)
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  saveAutoApprovalSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: SaveAutoApprovalSettingsDto,
  ) {
    return this.service.saveAutoApprovalSettings(body.value, user.id);
  }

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

  @Post(':id/financial-orchestration')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  orchestrateFinancialFlow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
  ) {
    return this.service.orchestrateFundedLoan(loanId, user.id);
  }

  @Post(':id/approve-disbursement')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  @Permissions(Permission.DISBURSEMENT_APPROVE)
  approveDisbursement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
  ) {
    return this.service.approveDisbursement(loanId, user.id);
  }

  @Post(':id/retry-disbursement')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  @Permissions(Permission.DISBURSEMENT_RETRY)
  retryDisbursement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
  ) {
    return this.service.retryDisbursement(loanId, user.id);
  }
}
