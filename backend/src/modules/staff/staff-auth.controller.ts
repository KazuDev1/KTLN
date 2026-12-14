import {
  Body,
  Controller,
  Get,
  Optional,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Public } from '@common/decorators/public.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { TurnstileService } from '@modules/turnstile/turnstile.service';
import { StaffLoginDto } from './dto/staff-auth.dto';
import { StaffAuthService } from './staff-auth.service';

// Keep local development from locking out an operator during repeated UI work.
// Production retains the lower limits that protect the public credential endpoint.
const STAFF_LOGIN_RATE_LIMIT_MULTIPLIER =
  process.env.NODE_ENV === 'production' ? 1 : 1000;

@ApiTags('Staff Auth')
@Controller({ path: 'staff/auth', version: '1' })
export class StaffAuthController {
  constructor(
    private readonly staffAuth: StaffAuthService,
    private readonly config: ConfigService,
    @Optional() private readonly turnstile?: TurnstileService,
  ) {}

  @Public()
  @Post('login')
  @SecurityRateLimit(
    {
      identifiers: ['ip'],
      key: 'staff-login-ip',
      limit: 12 * STAFF_LOGIN_RATE_LIMIT_MULTIPLIER,
      ttlSeconds: 900,
    },
    {
      identifiers: ['body.email'],
      key: 'staff-login-email',
      limit: 5 * STAFF_LOGIN_RATE_LIMIT_MULTIPLIER,
      ttlSeconds: 900,
    },
  )
  async login(
    @Body() input: StaffLoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.turnstile?.enforceForAction('login', input.turnstileToken, {
      remoteIp: request.ip,
      expectedAction: 'login',
    });
    const tokens = await this.staffAuth.login(
      input.email,
      input.password,
      Boolean(input.remember),
    );
    this.setRefreshCookie(
      response,
      tokens.refreshToken,
      Boolean(input.remember),
    );
    return this.publicTokenResponse(tokens);
  }

  @Public()
  @Post('refresh')
  @SecurityRateLimit({
    identifiers: ['ip'],
    key: 'staff-refresh-ip',
    limit: 30,
    ttlSeconds: 300,
  })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.assertCsrf(request);
    const refreshToken = this.readRefreshCookie(request);
    const tokens = await this.staffAuth.refresh(refreshToken);
    this.setRefreshCookie(
      response,
      tokens.refreshToken,
      tokens.refreshPersistent,
    );
    return this.publicTokenResponse(tokens);
  }

  @Public()
  @Post('logout')
  @SecurityRateLimit({
    identifiers: ['ip'],
    key: 'staff-logout-ip',
    limit: 30,
    ttlSeconds: 300,
  })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.assertCsrf(request);
    await this.staffAuth.logout(this.readRefreshCookie(request, false));
    response.clearCookie(this.cookieName(), this.cookieOptions());
    return { success: true };
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOkResponse({ description: 'Returns the current internal staff user.' })
  @StaffOnly()
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.staffAuth.me(user.id);
  }

  private publicTokenResponse(tokens: {
    accessToken: string;
    actorType: 'STAFF';
    expiresIn: number;
    refreshExpiresIn: number;
    refreshPersistent: boolean;
    refreshToken: string;
    tokenType: string;
    user: unknown;
  }) {
    const {
      refreshPersistent: _refreshPersistent,
      refreshToken: _refreshToken,
      ...response
    } = tokens;
    return response;
  }

  private setRefreshCookie(
    response: Response,
    refreshToken: string,
    persistent: boolean,
  ) {
    response.cookie(this.cookieName(), refreshToken, {
      ...this.cookieOptions(),
      ...(persistent ? { maxAge: 7 * 24 * 60 * 60 * 1000 } : {}),
    });
  }

  private cookieName(): string {
    return (
      this.config.get<string>('auth.staffRefreshCookieName') ??
      'p2p_staff_refresh'
    );
  }

  private cookieOptions() {
    const sameSite = (this.config.get<string>(
      'auth.staffRefreshCookieSameSite',
    ) ?? 'lax') as 'lax' | 'none' | 'strict';
    const environment = this.config.get<string>('app.environment');
    const domain = this.config.get<string>('auth.staffRefreshCookieDomain');
    return {
      ...(domain ? { domain } : {}),
      httpOnly: true,
      path: '/api/v1/staff/auth',
      sameSite,
      secure: environment === 'production' || sameSite === 'none',
    };
  }

  private readRefreshCookie(request: Request, required = true): string {
    const cookie = request.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${this.cookieName()}=`));
    const value = cookie?.slice(this.cookieName().length + 1);
    if (!value && required) {
      throw new AppException(ErrorCode.AUTH_REFRESH_TOKEN_INVALID);
    }
    return value ?? '';
  }

  private assertCsrf(request: Request) {
    if (request.headers['x-p2p-csrf'] !== '1') {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN);
    }
  }
}
