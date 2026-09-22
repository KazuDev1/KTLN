import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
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

@ApiBearerAuth()
@ApiTags('Investments')
@Roles(P2pRole.INVESTOR, P2pRole.LENDER)
@Controller({ path: 'investor', version: '1' })
export class InvestmentController {
  constructor(
    private readonly investments: InvestmentService,
    private readonly loans: LoanService,
    private readonly authService: AuthService,
  ) {}

  @Get('loans')
  marketplace(@Query() query: InvestorMarketplaceQueryDto) {
    return this.loans.marketplace(query);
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

  @Post('loans/:loanId/investments')
  @SecurityRateLimit({ identifiers: ['user', 'param.loanId'], key: 'investment-create', limit: 10, ttlSeconds: 300 })
  @RequireApprovedEkyc()
  @UseGuards(ApprovedEkycGuard)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Body() input: CreateInvestmentDto,
  ) {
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
  @SecurityRateLimit({ identifiers: ['user', 'body.loanId'], key: 'investment-create-direct', limit: 10, ttlSeconds: 300 })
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
