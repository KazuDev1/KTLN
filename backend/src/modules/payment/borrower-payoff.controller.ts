import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { isEntityIdentifier } from '@common/utils/id-generator';
import { ApprovedEkycGuard } from '@common/guards/approved-ekyc.guard';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { RequireApprovedEkyc } from '@common/decorators/require-approved-ekyc.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { CreatePayoffDto } from './dto/create-payoff.dto';
import { PaymentService } from './payment.service';

@ApiBearerAuth()
@ApiTags('Borrower Payoff')
@Controller({ path: 'borrower/loans', version: '1' })
export class BorrowerPayoffController {
  constructor(private readonly service: PaymentService) {}

  private assertPublicLoanId(id: string) {
    if (!isEntityIdentifier(id, 'loan', 'LN')) {
      throw new AppException(ErrorCode.INVALID_LOAN_ID);
    }
  }

  @Get(':loanId/payoff-quote')
  @ApiOperation({
    summary: 'Early Settlement quote',
    description:
      'normalInterest, unpaidDueInterest, overduePrincipalInterest, lateInterestOnUnpaidInterest, violationPenalty and unclassifiedOverdueCharges are additive semantic fields. Unknown components are null. earlySettlementFee is separate. lateFees/penaltyFee remain deprecated provider aggregates; overdueInterest remains the legacy unpaid due normal interest alias.',
  })
  @Roles(P2pRole.BORROWER)
  quote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    this.assertPublicLoanId(loanId);
    return this.service.getPayoffQuote(user.id, loanId);
  }

  @Post(':loanId/payoff')
  @SecurityRateLimit({
    identifiers: ['user', 'param.loanId'],
    key: 'borrower-loan-payoff',
    limit: 5,
    ttlSeconds: 300,
  })
  @RequireApprovedEkyc()
  @UseGuards(ApprovedEkycGuard)
  @Roles(P2pRole.BORROWER)
  payoff(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Body() input: CreatePayoffDto,
  ) {
    this.assertPublicLoanId(loanId);
    return this.service.requestFullPayoff(user.id, loanId, input);
  }
}
