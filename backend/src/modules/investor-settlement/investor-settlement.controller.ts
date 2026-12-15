import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApprovedEkycGuard } from '@common/guards/approved-ekyc.guard';
import { RequireApprovedEkyc } from '@common/decorators/require-approved-ekyc.decorator';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AuthService } from '@modules/auth/auth.service';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { CreateSettlementRequestDto } from './dto/create-settlement-request.dto';
import {
  BorrowerSettlementDecisionDto,
  BorrowerSettlementRejectDto,
  InvestorSettlementVoteDto,
} from './dto/settlement-consent.dto';
import { InvestorSettlementService } from './investor-settlement.service';

@ApiBearerAuth()
@ApiTags('Investor settlement requests')
@Roles(P2pRole.INVESTOR, P2pRole.LENDER)
@Controller({ path: 'investor', version: '1' })
export class InvestorSettlementController {
  constructor(
    private readonly service: InvestorSettlementService,
    private readonly auth: AuthService,
  ) {}

  @Get('investments/:investmentId/settlement-request-preview')
  preview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('investmentId') investmentId: string,
  ) {
    return this.service.investorPreview(user.id, investmentId);
  }

  @Get('settlement-requests')
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.service.investorList(user.id);
  }

  @Get('settlement-requests/:requestId')
  detail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
  ) {
    return this.service.investorDetail(user.id, requestId);
  }

  @Post('investments/:investmentId/settlement-requests')
  @SecurityRateLimit({
    identifiers: ['user', 'param.investmentId'],
    key: 'investor-settlement-create',
    limit: 4,
    ttlSeconds: 300,
  })
  @RequireApprovedEkyc()
  @UseGuards(ApprovedEkycGuard)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('investmentId') investmentId: string,
    @Body() input: CreateSettlementRequestDto,
  ) {
    await this.auth.verifyTransactionPin(user.id, input.transactionPin);
    const otp = await this.auth.verifySmartOtp(user.id, {
      otp: input.smartOtp,
    });
    return this.service.createRequest(
      user.id,
      investmentId,
      otp.verificationReference ?? null,
    );
  }

  @Post('settlement-requests/:requestId/vote')
  @SecurityRateLimit({
    identifiers: ['user', 'param.requestId'],
    key: 'investor-settlement-vote',
    limit: 8,
    ttlSeconds: 300,
  })
  async vote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
    @Body() input: InvestorSettlementVoteDto,
  ) {
    await this.auth.verifyTransactionPin(user.id, input.transactionPin);
    const otp = await this.auth.verifySmartOtp(user.id, {
      otp: input.smartOtp,
    });
    return this.service.vote(
      user.id,
      requestId,
      input.decision,
      otp.verificationReference ?? null,
    );
  }

  @Post('settlement-requests/:requestId/cancel')
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
  ) {
    return this.service.cancel(user.id, requestId);
  }
}

@ApiBearerAuth()
@ApiTags('Borrower settlement requests')
@Roles(P2pRole.BORROWER)
@Controller({ path: 'borrower', version: '1' })
export class BorrowerInvestorSettlementController {
  constructor(
    private readonly service: InvestorSettlementService,
    private readonly auth: AuthService,
  ) {}

  @Get('settlement-requests')
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.service.borrowerList(user.id);
  }

  @Get('settlement-requests/:requestId')
  detail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
  ) {
    return this.service.borrowerDetail(user.id, requestId);
  }

  @Post('settlement-requests/:requestId/accept')
  @SecurityRateLimit({
    identifiers: ['user', 'param.requestId'],
    key: 'borrower-investor-settlement-accept',
    limit: 4,
    ttlSeconds: 300,
  })
  async accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
    @Body() input: BorrowerSettlementDecisionDto,
  ) {
    await this.auth.verifyTransactionPin(user.id, input.transactionPin);
    const otp = await this.auth.verifySmartOtp(user.id, {
      otp: input.smartOtp,
    });
    return this.service.borrowerDecision(
      user.id,
      requestId,
      'ACCEPT',
      otp.verificationReference ?? null,
      input.quoteId,
      input.quoteToken,
    );
  }

  @Post('settlement-requests/:requestId/reject')
  @SecurityRateLimit({
    identifiers: ['user', 'param.requestId'],
    key: 'borrower-investor-settlement-reject',
    limit: 4,
    ttlSeconds: 300,
  })
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
    @Body() input: BorrowerSettlementRejectDto,
  ) {
    await this.auth.verifyTransactionPin(user.id, input.transactionPin);
    const otp = await this.auth.verifySmartOtp(user.id, {
      otp: input.smartOtp,
    });
    return this.service.borrowerDecision(
      user.id,
      requestId,
      'REJECT',
      otp.verificationReference ?? null,
    );
  }
}
