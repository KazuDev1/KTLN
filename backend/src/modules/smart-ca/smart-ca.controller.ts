import { Controller, Delete, Get, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import { Public } from '@common/decorators/public.decorator';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { SmartCaOAuthService } from './smart-ca-oauth.service';
import {
  SmartCaOAuthCallbackDto,
  SmartCaOAuthLaunchDto,
} from './dto/smart-ca-oauth-callback.dto';

@ApiBearerAuth()
@ApiTags('SmartCA')
@Controller({ path: 'borrower/smart-ca', version: '1' })
export class SmartCaController {
  constructor(private readonly service: SmartCaOAuthService) {}

  @Post('authorization')
  @Roles(P2pRole.BORROWER)
  @SecurityRateLimit({
    identifiers: ['user'],
    key: 'smartca-authorization-start',
    limit: 5,
    ttlSeconds: 300,
  })
  startAuthorization(@CurrentUser() user: AuthenticatedUser) {
    return this.service.startAuthorization(user.id);
  }

  @Get('connection')
  @Roles(P2pRole.BORROWER)
  connection(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getConnectionStatus(user.id);
  }

  @Delete('connection')
  @Roles(P2pRole.BORROWER)
  disconnect(@CurrentUser() user: AuthenticatedUser) {
    return this.service.disconnect(user.id);
  }
}

@ApiTags('SmartCA integrations')
@Controller({ path: 'integrations/smart-ca/oauth', version: '1' })
export class SmartCaOAuthController {
  constructor(private readonly service: SmartCaOAuthService) {}

  @Public()
  @Get('launch')
  @SecurityRateLimit({
    identifiers: ['ip'],
    key: 'smartca-oauth-launch',
    limit: 20,
    ttlSeconds: 300,
  })
  async launch(
    @Query() input: SmartCaOAuthLaunchDto,
    @Res() response: Response,
  ) {
    const html = await this.service.authorizationForm(input.state);
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'unsafe-inline'; form-action https: http:",
    );
    response.send(html);
  }

  @Public()
  @Get('callback')
  @SecurityRateLimit({
    identifiers: ['ip'],
    key: 'smartca-oauth-callback',
    limit: 30,
    ttlSeconds: 300,
  })
  callback(@Query() input: SmartCaOAuthCallbackDto) {
    return this.service.completeAuthorization(input.code, input.state);
  }
}
