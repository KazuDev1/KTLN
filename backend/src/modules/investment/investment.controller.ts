import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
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
  marketplace() {
    return this.loans.marketplace();
  }

  @Get('investments')
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.investments.listMine(user.id);
  }

  @Post('loans/:loanId/investments')
  @RequireApprovedEkyc()
  @UseGuards(ApprovedEkycGuard)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Body() input: CreateInvestmentDto,
  ) {
    await this.authService.verifySmartOtp(user.id, { otp: input.smartOtp });
    return this.investments.create(user.id, loanId, input);
  }
}
