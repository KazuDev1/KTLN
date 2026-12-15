import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AuthService } from '@modules/auth/auth.service';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { CastRescheduleVoteDto } from './dto/reschedule-vote.dto';
import { LoanRescheduleService } from './loan-reschedule.service';

@ApiBearerAuth()
@ApiTags('Reschedule votes')
@Roles(P2pRole.INVESTOR, P2pRole.LENDER)
@Controller({ path: 'investor/reschedule-votes', version: '1' })
export class InvestorRescheduleVoteController {
  constructor(
    private readonly reschedules: LoanRescheduleService,
    private readonly auth: AuthService,
  ) {}

  @Get(':requestId')
  detail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
  ) {
    return this.reschedules.getVoteDetail(requestId, user.id);
  }

  @Post(':requestId')
  @SecurityRateLimit({
    identifiers: ['user', 'param.requestId'],
    key: 'reschedule-vote',
    limit: 6,
    ttlSeconds: 300,
  })
  async vote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
    @Body() input: CastRescheduleVoteDto,
    @Req() request: Request,
  ) {
    const verification = await this.auth.verifySmartOtp(user.id, {
      otp: input.smartOtp,
    });
    return this.reschedules.castVote(requestId, user.id, input.decision, {
      verificationReference: verification.verificationReference ?? null,
      ipAddress: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  }
}
