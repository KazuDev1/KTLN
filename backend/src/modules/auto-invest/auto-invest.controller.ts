import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { RequireApprovedEkyc } from '@common/decorators/require-approved-ekyc.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import { ApprovedEkycGuard } from '@common/guards/approved-ekyc.guard';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AuthService } from '@modules/auth/auth.service';
import { AutoInvestService } from './auto-invest.service';
import {
  SetupAutoInvestDto,
  UpdateAutoInvestDto,
} from './dto/setup-auto-invest.dto';

@ApiBearerAuth()
@ApiTags('Auto Invest')
@Roles(P2pRole.INVESTOR, P2pRole.LENDER)
@RequireApprovedEkyc()
@UseGuards(ApprovedEkycGuard)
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

  @Get('executions')
  executions(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listMyExecutions(user.id);
  }

  @Post('setup')
  async setup(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: SetupAutoInvestDto,
  ) {
    await this.service.validateForSigning(user.id, input);
    await this.auth.verifyTransactionPin(user.id, input.transactionPin);
    const otp = await this.auth.verifySmartOtp(user.id, {
      otp: input.smartOtp,
    });
    return this.service.setup(user.id, input, otp.verificationReference);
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
    let verificationReference: string | undefined;
    if (requiresSignature) {
      if (!input.transactionPin || !input.smartOtp) {
        throw new BadRequestException(
          'PIN and Smart OTP are required when increasing investment limits',
        );
      }
      await this.auth.verifyTransactionPin(user.id, input.transactionPin);
      const otp = await this.auth.verifySmartOtp(user.id, {
        otp: input.smartOtp,
      });
      verificationReference = otp.verificationReference;
    }
    return this.service.update(user.id, input, verificationReference);
  }

  @Patch('resume')
  resume(@CurrentUser() user: AuthenticatedUser) {
    return this.service.resume(user.id);
  }

  @Patch('cancel')
  cancel(@CurrentUser() user: AuthenticatedUser) {
    return this.service.cancel(user.id);
  }
}
