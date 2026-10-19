import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AuthService } from '@modules/auth/auth.service';
import { AutoInvestService } from './auto-invest.service';
import {
  SetupAutoInvestDto,
  TopUpAutoInvestDto,
  UpdateAutoInvestDto,
} from './dto/setup-auto-invest.dto';

@ApiBearerAuth()
@ApiTags('Auto Invest')
@Roles(P2pRole.INVESTOR, P2pRole.LENDER)
@Controller({ path: 'investor/auto-invest', version: '1' })
export class AutoInvestController {
  constructor(
    private readonly service: AutoInvestService,
    private readonly auth: AuthService,
  ) {}

  @Get()
  get(@CurrentUser() user: AuthenticatedUser) {
    return this.service.get(user.id);
  }

  @Post('setup')
  async setup(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: SetupAutoInvestDto,
  ) {
    await this.service.validateForSigning(user.id, input);
    await this.auth.verifyTransactionPin(user.id, input.transactionPin);
    await this.auth.verifySmartOtp(user.id, { otp: input.smartOtp });
    return this.service.setup(user.id, input);
  }

  @Patch('pause')
  pause(@CurrentUser() user: AuthenticatedUser) {
    return this.service.pause(user.id);
  }

  @Patch()
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: UpdateAutoInvestDto,
  ) {
    await this.service.validateForSigning(user.id, input);
    const requiresSignature = await this.service.requiresUpdateSignature(
      user.id,
      input,
    );
    if (requiresSignature) {
      if (!input.transactionPin || !input.smartOtp) {
        throw new BadRequestException(
          'PIN and Smart OTP are required when increasing investment limits',
        );
      }
      await this.auth.verifyTransactionPin(user.id, input.transactionPin);
      await this.auth.verifySmartOtp(user.id, { otp: input.smartOtp });
    }
    return this.service.update(user.id, input);
  }

  @Patch('resume')
  resume(@CurrentUser() user: AuthenticatedUser) {
    return this.service.resume(user.id);
  }

  @Post('top-up')
  async topUp(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: TopUpAutoInvestDto,
  ) {
    await this.auth.verifyTransactionPin(user.id, input.transactionPin);
    await this.auth.verifySmartOtp(user.id, { otp: input.smartOtp });
    return this.service.topUp(user.id, input.amount, input.idempotencyKey);
  }
}
