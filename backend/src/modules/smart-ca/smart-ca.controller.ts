import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import { Public } from '@common/decorators/public.decorator';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { SmartCaOAuthService } from './smart-ca-oauth.service';
import { SmartCaAccountService } from './smart-ca-account.service';
import {
  SmartCaOAuthCallbackDto,
  SmartCaOAuthLaunchDto,
  SmartCaStartAuthorizationDto,
} from './dto/smart-ca-oauth-callback.dto';

@ApiBearerAuth()
@ApiTags('SmartCA')
@Controller({ path: ['borrower/smart-ca', 'investor/smart-ca'], version: '1' })
export class SmartCaController {
  constructor(
    private readonly service: SmartCaOAuthService,
    private readonly account: SmartCaAccountService,
  ) {}

  @Post('authorization')
  @Roles(P2pRole.BORROWER, P2pRole.INVESTOR, P2pRole.LENDER)
  @SecurityRateLimit({
    identifiers: ['user'],
    key: 'smartca-authorization-start',
    limit: 5,
    ttlSeconds: 300,
  })
  startAuthorization(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @Body() input?: SmartCaStartAuthorizationDto,
  ) {
    const forwardedProto = request.headers['x-forwarded-proto'];
    const proto = Array.isArray(forwardedProto)
      ? forwardedProto[0]
      : forwardedProto?.split(',')[0]?.trim() || request.protocol || 'http';
    const host = request.get('host');
    const requestOrigin = host ? `${proto}://${host}` : undefined;
    return this.service.startAuthorization(
      user.id,
      requestOrigin,
      input?.redirectTarget,
    );
  }

  @Get('connection')
  @Roles(P2pRole.BORROWER, P2pRole.INVESTOR, P2pRole.LENDER)
  connection(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getConnectionStatus(user.id);
  }

  @Delete('connection')
  @Roles(P2pRole.BORROWER, P2pRole.INVESTOR, P2pRole.LENDER)
  disconnect(@CurrentUser() user: AuthenticatedUser) {
    return this.service.disconnect(user.id);
  }

  @Get('userinfo')
  @Roles(P2pRole.BORROWER, P2pRole.INVESTOR, P2pRole.LENDER)
  userinfo(@CurrentUser() user: AuthenticatedUser) {
    return this.account.getUserInfo(user.id);
  }

  @Get('credentials')
  @Roles(P2pRole.BORROWER, P2pRole.INVESTOR, P2pRole.LENDER)
  credentials(@CurrentUser() user: AuthenticatedUser) {
    return this.account.listValidCredentials(user.id);
  }

  @Get('credentials/:credentialId')
  @Roles(P2pRole.BORROWER, P2pRole.INVESTOR, P2pRole.LENDER)
  credential(
    @CurrentUser() user: AuthenticatedUser,
    @Param('credentialId') credentialId: string,
  ) {
    return this.account.getPublicCredentialInfo(user.id, credentialId);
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
  async callback(
    @Query() input: SmartCaOAuthCallbackDto,
    @Res() response: Response,
    @Req() request: Request,
  ) {
    try {
      const result = await this.service.completeAuthorization(
        input.code,
        input.state,
      );

      if (
        request.headers.accept?.includes('application/json') &&
        !request.headers.accept?.includes('text/html')
      ) {
        return response.json({ connected: true });
      }

      const appReturnUrl = this.buildAppReturnUrl(
        result.redirectTarget,
        'success',
      );
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
      );
      return response.send(`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Liên kết SmartCA thành công | LendMate</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: #F8FAFC;
      color: #0F172A;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 24px;
    }
    .card {
      background: #FFFFFF;
      max-width: 420px;
      width: 100%;
      padding: 36px 28px;
      border-radius: 20px;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.03);
      text-align: center;
      border: 1px solid #E2E8F0;
    }
    .icon-wrap {
      width: 72px;
      height: 72px;
      background: #ECFDF5;
      color: #10B981;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 20px;
      border: 2px solid #D1FAE5;
    }
    .icon-wrap svg {
      width: 38px;
      height: 38px;
    }
    h1 {
      font-size: 20px;
      font-weight: 700;
      color: #0F172A;
      margin-bottom: 10px;
    }
    p {
      font-size: 14px;
      color: #64748B;
      line-height: 1.6;
      margin-bottom: 20px;
    }
    .btn {
      display: inline-block;
      width: 100%;
      padding: 14px 20px;
      border-radius: 12px;
      background: #1D4ED8;
      color: #FFFFFF;
      font-size: 15px;
      font-weight: 600;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon-wrap">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M20 6L9 17l-5-5"/>
      </svg>
    </div>
    <h1>Liên kết SmartCA thành công</h1>
    <p>Tài khoản VNPT SmartCA của bạn đã được kết nối với LendMate thành công.</p>
    <p>Đang tự động quay lại ứng dụng PERA...</p>
    <a class="btn" href="${this.escapeHtmlAttr(appReturnUrl)}">Quay lại ứng dụng PERA</a>
  </div>
  <script>setTimeout(function(){window.location.replace(${JSON.stringify(appReturnUrl).replace(/</g, '\\u003c')});},400);</script>
</body>
</html>`);
    } catch (error) {
      if (
        request.headers.accept?.includes('application/json') &&
        !request.headers.accept?.includes('text/html')
      ) {
        throw error;
      }
      const redirectTarget = await this.service
        .findRedirectTargetForState(input?.state)
        .catch(() => null);
      const appReturnUrl = this.buildAppReturnUrl(redirectTarget, 'error');
      response.status(400);
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'",
      );
      const identityMismatch =
        error instanceof AppException &&
        error.code === ErrorCode.SMART_CA_IDENTITY_NOT_MATCHED;
      const failureMessage = identityMismatch
        ? 'Thông tin tài khoản SmartCA không phù hợp với hồ sơ eKYC. Vui lòng sử dụng tài khoản SmartCA cá nhân đăng ký bằng CCCD chính chủ.'
        : 'Không thể hoàn tất liên kết tài khoản VNPT SmartCA. Phiên liên kết có thể đã hết hạn hoặc bị hủy.';
      return response.send(`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Liên kết SmartCA thất bại | LendMate</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: #F8FAFC;
      color: #0F172A;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 24px;
    }
    .card {
      background: #FFFFFF;
      max-width: 420px;
      width: 100%;
      padding: 36px 28px;
      border-radius: 20px;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.03);
      text-align: center;
      border: 1px solid #E2E8F0;
    }
    .icon-wrap {
      width: 72px;
      height: 72px;
      background: #FEF2F2;
      color: #EF4444;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 20px;
      border: 2px solid #FEE2E2;
    }
    .icon-wrap svg {
      width: 38px;
      height: 38px;
    }
    h1 {
      font-size: 20px;
      font-weight: 700;
      color: #0F172A;
      margin-bottom: 10px;
    }
    p {
      font-size: 14px;
      color: #64748B;
      line-height: 1.6;
      margin-bottom: 24px;
    }
    .btn {
      display: inline-block;
      width: 100%;
      padding: 14px 20px;
      border-radius: 12px;
      background: #1D4ED8;
      color: #FFFFFF;
      font-size: 15px;
      font-weight: 600;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon-wrap">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <line x1="18" y1="6" x2="6" y2="18"/>
        <line x1="6" y1="6" x2="18" y2="18"/>
      </svg>
    </div>
    <h1>Liên kết không thành công</h1>
    <p>${failureMessage}</p>
    <a class="btn" href="${this.escapeHtmlAttr(appReturnUrl)}">Quay lại ứng dụng PERA</a>
  </div>
</body>
</html>`);
    }
  }

  private buildAppReturnUrl(
    redirectTarget: string | null | undefined,
    status: 'success' | 'error',
  ): string {
    try {
      const url = new URL(redirectTarget || 'p2plending://smart-ca-callback');
      url.searchParams.set('status', status);
      return url.toString();
    } catch {
      return `p2plending://smart-ca-callback?status=${status}`;
    }
  }

  private escapeHtmlAttr(value: string): string {
    return value.replace(
      /[&"'<>]/g,
      (char) =>
        ({
          '&': '&amp;',
          '"': '&quot;',
          "'": '&#39;',
          '<': '&lt;',
          '>': '&gt;',
        })[char]!,
    );
  }
}
