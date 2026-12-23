import { Controller, Get, Post, Param, Body, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { AgreementSigningService } from './agreement-signing.service';
import { AgreementEvidenceService } from './agreement-evidence.service';
import {
  AgreementVersionDto,
  StartAgreementDto,
  SignAgreementDto,
} from './dto/sign-agreement.dto';

@Roles(P2pRole.BORROWER, P2pRole.INVESTOR, P2pRole.LENDER)
@Controller({ path: 'contracts/signing', version: '1' })
export class AgreementSigningController {
  constructor(
    private service: AgreementSigningService,
    private evidence: AgreementEvidenceService,
  ) {}
  @Get('mine') mine(@CurrentUser() u: AuthenticatedUser) {
    return this.service.mine(u.id);
  }
  @Get(':loanId') view(
    @CurrentUser() u: AuthenticatedUser,
    @Param('loanId') id: string,
  ) {
    return this.service.view(id, u.id);
  }
  @Get(':loanId/content') async content(
    @CurrentUser() u: AuthenticatedUser,
    @Param('loanId') id: string,
    @Res() res: Response,
  ) {
    const pdf = await this.service.content(id, u.id);
    res
      .set({
        'Content-Type': 'application/pdf',
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
      })
      .end(pdf);
  }
  @Post(':loanId/sign')
  @SecurityRateLimit({
    identifiers: ['user', 'param.loanId'],
    key: 'agreement-sign',
    limit: 10,
    ttlSeconds: 300,
  })
  sign(
    @CurrentUser() u: AuthenticatedUser,
    @Param('loanId') id: string,
    @Body() dto: SignAgreementDto,
  ) {
    return this.service.sign(id, u.id, dto);
  }
  @Post(':loanId/decline') decline(
    @CurrentUser() u: AuthenticatedUser,
    @Param('loanId') id: string,
    @Body() dto: AgreementVersionDto,
  ) {
    return this.service.decline(id, u.id, dto);
  }
  @Post(':loanId/smart-ca/transactions')
  @SecurityRateLimit({
    identifiers: ['user', 'param.loanId'],
    key: 'agreement-smartca',
    limit: 6,
    ttlSeconds: 300,
  })
  start(
    @CurrentUser() u: AuthenticatedUser,
    @Param('loanId') id: string,
    @Body() dto: StartAgreementDto,
  ) {
    return this.service.start(id, u.id, dto.contractId, dto.credentialId);
  }
  @Get(':loanId/smart-ca/current-transaction') async current(
    @CurrentUser() u: AuthenticatedUser,
    @Param('loanId') id: string,
  ) {
    return this.evidence.read(await this.service.owned(id, u.id), u.id);
  }
  @Get(':loanId/smart-ca/transactions/:tx') async read(
    @CurrentUser() u: AuthenticatedUser,
    @Param('loanId') id: string,
    @Param('tx') tx: string,
  ) {
    return this.evidence.read(await this.service.owned(id, u.id), u.id, tx);
  }
  @Post(':loanId/smart-ca/transactions/:tx/confirm') async confirm(
    @CurrentUser() u: AuthenticatedUser,
    @Param('loanId') id: string,
    @Param('tx') tx: string,
  ) {
    return this.evidence.read(
      await this.service.owned(id, u.id),
      u.id,
      tx,
      true,
    );
  }
}
