import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApprovedEkycGuard } from '@common/guards/approved-ekyc.guard';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { RequireApprovedEkyc } from '@common/decorators/require-approved-ekyc.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { CreateRepaymentDto } from './dto/create-repayment.dto';
import { PaymentService } from './payment.service';
import { P2pAuthService } from '@modules/p2p-auth/p2p-auth.service';

@ApiBearerAuth()
@ApiTags('Payments')
@Controller({ path: 'payments', version: '1' })
export class PaymentController {
  constructor(
    private readonly service: PaymentService,
    private readonly p2pAuthService: P2pAuthService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listForUser(user.id);
  }

  @Post('repayments')
  @RequireApprovedEkyc()
  @UseGuards(ApprovedEkycGuard)
  @Roles(P2pRole.BORROWER)
  async repay(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateRepaymentDto,
  ) {
    await this.p2pAuthService.verifySmartOtp(user.id, { otp: input.smartOtp });
    return this.service.requestRepayment(user.id, input);
  }
}
