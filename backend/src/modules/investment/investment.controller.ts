import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
  Optional,
} from '@nestjs/common';
import { ApprovedEkycGuard } from '@common/guards/approved-ekyc.guard';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { RequireApprovedEkyc } from '@common/decorators/require-approved-ekyc.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { LoanService } from '@modules/loan/loan.service';
import { CreateInvestmentDto } from './dto/create-investment.dto';
import { InvestmentService } from './investment.service';
import { AuthService } from '@modules/auth/auth.service';
import { INVESTMENT_POLICY } from './investment.policy';
import { InvestorMarketplaceQueryDto } from '@modules/loan/dto/investor-marketplace-query.dto';
import { InvestmentListQueryDto } from './dto/investment-list-query.dto';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { InvestorExitService } from './investor-exit.service';
import { CreateInvestorExitDto } from './dto/create-investor-exit.dto';
import { AcceptInvestorExitDto } from './dto/accept-investor-exit.dto';
import { createHash } from 'crypto';

@ApiBearerAuth()
@ApiTags('Investments')
@Roles(P2pRole.INVESTOR, P2pRole.LENDER)
@Controller({ path: 'investor', version: '1' })
export class InvestmentController {
  constructor(
    private readonly investments: InvestmentService,
    private readonly loans: LoanService,
    private readonly authService: AuthService,
    @Optional() private readonly exits?: InvestorExitService,
  ) {}

  @Get('loans')
  marketplace(@Query() query: InvestorMarketplaceQueryDto) {
    return this.loans.marketplace(query);
  }

  @Get('loans/:loanId/credit-score')
  borrowerCreditScore(@Param('loanId') loanId: string) {
    return this.loans.getBorrowerCreditScoreForLoan(loanId);
  }

  @Get('constraints')
  constraints() {
    return INVESTMENT_POLICY;
  }

  @Get('loan-products')
  loanProducts() {
    return this.loans.listInvestmentProducts();
  }

  @Get('investments/summary')
  summary(@CurrentUser() user: AuthenticatedUser) {
    return this.investments.summary(user.id);
  }

  @Get('investments')
  mine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: InvestmentListQueryDto,
  ) {
    return this.investments.listMine(user.id, query);
  }

  @Get('investments/:investmentId/exit-preview')
  exitPreview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('investmentId') investmentId: string,
  ) {
    return this.exits!.preview(user.id, investmentId);
  }

  @Post('investments/:investmentId/exit-requests')
  @SecurityRateLimit({
    identifiers: ['user', 'param.investmentId'],
    key: 'investor-exit-create',
    limit: 4,
    ttlSeconds: 300,
  })
  @RequireApprovedEkyc()
  @UseGuards(ApprovedEkycGuard)
  async createExitRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('investmentId') investmentId: string,
    @Body() input: CreateInvestorExitDto,
  ) {
    if (!input.acceptTerms)
      throw new BadRequestException('Transfer terms must be accepted');
    if (!input.acceptAccruedInterestWaiver)
      throw new BadRequestException('Accrued interest waiver must be accepted');
    await this.authService.verifyTransactionPin(user.id, input.transactionPin);
    const otp = await this.authService.verifySmartOtp(user.id, {
      otp: input.smartOtp,
    });
    return this.exits!.createRequest(
      user.id,
      investmentId,
      {
        acceptedAt: new Date(),
        securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP',
        accruedInterestWaiverAccepted: true,
        termsHash: createHash('sha256')
          .update(
            'INVESTOR_TRANSFER_MVP_V1:FULL_EXIT:PAR:NO_FEE:WAIVED_TO_BUYER',
          )
          .digest('hex'),
        termsVersion: 'INVESTOR_TRANSFER_MVP_V1',
        verificationReference: otp.verificationReference ?? null,
      },
      input.requestedPrincipal,
    );
  }

  @Get('investment-exits/listings')
  exitListings(@CurrentUser() user: AuthenticatedUser) {
    return this.exits!.listings(user.id);
  }

  @Get('investment-exits/mine')
  myExits(@CurrentUser() user: AuthenticatedUser) {
    return this.exits!.mine(user.id);
  }

  @Post('investment-exits/:exitRequestId/cancel')
  cancelExit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('exitRequestId') exitRequestId: string,
  ) {
    return this.exits!.cancelRequest(user.id, exitRequestId);
  }

  @Post('investment-exits/:exitRequestId/accept')
  @SecurityRateLimit({
    identifiers: ['user', 'param.exitRequestId'],
    key: 'investor-exit-accept',
    limit: 4,
    ttlSeconds: 300,
  })
  @RequireApprovedEkyc()
  @UseGuards(ApprovedEkycGuard)
  async acceptExit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('exitRequestId') exitRequestId: string,
    @Body() input: AcceptInvestorExitDto,
  ) {
    if (!input.acceptTerms)
      throw new BadRequestException('Transfer terms must be accepted');
    await this.authService.verifyTransactionPin(user.id, input.transactionPin);
    const otp = await this.authService.verifySmartOtp(user.id, {
      otp: input.smartOtp,
    });
    return this.exits!.accept(user.id, exitRequestId, {
      acceptedAt: new Date(),
      securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP',
      termsHash: createHash('sha256')
        .update('INVESTOR_TRANSFER_MVP_V1:FULL_EXIT:PAR:NO_FEE:WAIVED_TO_BUYER')
        .digest('hex'),
      termsVersion: 'INVESTOR_TRANSFER_MVP_V1',
      verificationReference: otp.verificationReference ?? null,
    });
  }

  @Post('loans/:loanId/investments')
  @SecurityRateLimit({
    identifiers: ['user', 'param.loanId'],
    key: 'investment-create',
    limit: 10,
    ttlSeconds: 300,
  })
  @RequireApprovedEkyc()
  @UseGuards(ApprovedEkycGuard)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Body() input: CreateInvestmentDto,
  ) {
    if (input.signatureMethod === 'SMART_CA') {
      return this.investments.create(user.id, loanId, input);
    }
    if (!input.transactionPin) {
      throw new BadRequestException('Transaction PIN is required');
    }
    if (!input.smartOtp) {
      throw new BadRequestException('Smart OTP is required');
    }
    await this.authService.verifyTransactionPin(user.id, input.transactionPin);
    const otpVerification = await this.authService.verifySmartOtp(user.id, {
      otp: input.smartOtp,
    });
    return otpVerification.verificationReference
      ? this.investments.create(
          user.id,
          loanId,
          input,
          otpVerification.verificationReference,
        )
      : this.investments.create(user.id, loanId, input);
  }

  @Post('investments')
  @SecurityRateLimit({
    identifiers: ['user', 'body.loanId'],
    key: 'investment-create-direct',
    limit: 10,
    ttlSeconds: 300,
  })
  @RequireApprovedEkyc()
  @UseGuards(ApprovedEkycGuard)
  async createDirect(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateInvestmentDto,
  ) {
    const targetLoanId = input.loanId;
    if (!targetLoanId) {
      throw new BadRequestException('loanId is required');
    }
    if (input.signatureMethod === 'SMART_CA') {
      return this.investments.create(user.id, targetLoanId, input);
    }
    if (!input.transactionPin) {
      throw new BadRequestException('Transaction PIN is required');
    }
    if (!input.smartOtp) {
      throw new BadRequestException('Smart OTP is required');
    }
    await this.authService.verifyTransactionPin(user.id, input.transactionPin);
    const otpVerification = await this.authService.verifySmartOtp(user.id, {
      otp: input.smartOtp,
    });
    return otpVerification.verificationReference
      ? this.investments.create(
          user.id,
          targetLoanId,
          input,
          otpVerification.verificationReference,
        )
      : this.investments.create(user.id, targetLoanId, input);
  }
}
