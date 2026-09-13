import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Public } from '@common/decorators/public.decorator';
import { AppUserOnly } from '@common/decorators/app-user-only.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AuthService } from './auth.service';
import { AuthTokenResponseDto } from './dto/auth-token-response.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { FirebaseLoginDto } from './dto/firebase-login.dto';
import {
  PasswordResetConfirmDto,
  PasswordResetRequestDto,
} from './dto/password-reset.dto';
import {
  ChangePasswordDto,
  SetTransactionPinDto,
  VerifyTransactionPinDto,
} from './dto/account-security.dto';
import {
  ConfirmSmartOtpDto,
  DisableSmartOtpDto,
  VerifySmartOtpDto,
} from './dto/smart-otp.dto';
import {
  BiometricEnrollDto,
  BiometricLoginDto,
  BiometricRevokeDto,
} from './dto/biometric.dto';
import { RegisterDto } from './dto/register.dto';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';

@ApiTags('Auth')
@AppUserOnly()
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  register(@Body() input: RegisterDto) {
    return this.authService.register(input);
  }

  @Public()
  @Post('firebase/login')
  firebaseLogin(@Body() input: FirebaseLoginDto) {
    return this.authService.firebaseLogin(input.idToken);
  }

  @Public()
  @Post('password-reset/request')
  @SecurityRateLimit(
    { identifiers: ['ip'], key: 'password-reset-request-ip', limit: 12, ttlSeconds: 900 },
    { identifiers: ['body.phoneNumber'], key: 'password-reset-request-phone', limit: 3, ttlSeconds: 900 },
  )
  requestPasswordReset(@Body() input: PasswordResetRequestDto) {
    return this.authService.requestPasswordReset(input.phoneNumber);
  }

  @Public()
  @Post('password-reset/confirm')
  @SecurityRateLimit(
    { identifiers: ['ip'], key: 'password-reset-confirm-ip', limit: 15, ttlSeconds: 900 },
    { identifiers: ['body.phoneNumber'], key: 'password-reset-confirm-phone', limit: 5, ttlSeconds: 900 },
  )
  confirmPasswordReset(@Body() input: PasswordResetConfirmDto) {
    return this.authService.resetPassword(input);
  }

  @Public()
  @Post('login')
  @SecurityRateLimit(
    { identifiers: ['ip'], key: 'app-login-ip', limit: 20, ttlSeconds: 900 },
    { identifiers: ['body.phoneNumber'], key: 'app-login-phone', limit: 5, ttlSeconds: 900 },
  )
  @ApiOkResponse({ type: AuthTokenResponseDto })
  login(@Body() input: LoginDto) {
    return this.authService.login(input);
  }

  @Public()
  @Post('refresh')
  @ApiOkResponse({ type: AuthTokenResponseDto })
  refresh(@Body() input: RefreshTokenDto) {
    return this.authService.refresh(input.refreshToken);
  }

  @Public()
  @Post('logout')
  logout(@Body() input: RefreshTokenDto) {
    return this.authService.logout(input.refreshToken);
  }

  @Post('logout-all')
  @ApiBearerAuth()
  logoutAll(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.logoutAll(user.id);
  }

  @Get('security/status')
  @ApiBearerAuth()
  securityStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.securityStatus(user.id);
  }

  @Post('change-password')
  @ApiBearerAuth()
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user.id, input);
  }

  @Post('transaction-pin')
  @ApiBearerAuth()
  setTransactionPin(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: SetTransactionPinDto,
  ) {
    return this.authService.setTransactionPin(user.id, input);
  }

  @Post('transaction-pin/verify')
  @ApiBearerAuth()
  @SecurityRateLimit({ identifiers: ['user'], key: 'transaction-pin-verify', limit: 8, ttlSeconds: 300 })
  verifyTransactionPin(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: VerifyTransactionPinDto,
  ) {
    return this.authService.verifyTransactionPin(user.id, input.pin);
  }

  @Post('smart-otp/activate')
  @ApiBearerAuth()
  @SecurityRateLimit({ identifiers: ['user'], key: 'smart-otp-activate', limit: 3, ttlSeconds: 900 })
  activateSmartOtp(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.activateSmartOtp(user.id);
  }

  @Post('smart-otp/activate/confirm')
  @ApiBearerAuth()
  @SecurityRateLimit({ identifiers: ['user'], key: 'smart-otp-confirm', limit: 5, ttlSeconds: 300 })
  confirmSmartOtpActivation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: ConfirmSmartOtpDto,
  ) {
    return this.authService.confirmSmartOtpActivation(user.id, input);
  }

  @Post('smart-otp/verify')
  @ApiBearerAuth()
  @SecurityRateLimit({ identifiers: ['user'], key: 'smart-otp-verify', limit: 8, ttlSeconds: 300 })
  verifySmartOtp(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: VerifySmartOtpDto,
  ) {
    return this.authService.verifySmartOtp(user.id, input);
  }

  @Post('smart-otp/disable')
  @ApiBearerAuth()
  @SecurityRateLimit({ identifiers: ['user'], key: 'smart-otp-disable', limit: 3, ttlSeconds: 900 })
  disableSmartOtp(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: DisableSmartOtpDto,
  ) {
    return this.authService.disableSmartOtp(user.id, input);
  }

  @Post('biometric/enroll')
  @ApiBearerAuth()
  @SecurityRateLimit({ identifiers: ['user'], key: 'biometric-enroll', limit: 5, ttlSeconds: 900 })
  enrollBiometric(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: BiometricEnrollDto,
  ) {
    return this.authService.enrollBiometric(user.id, input);
  }

  @Public()
  @Post('biometric/login')
  @SecurityRateLimit({ identifiers: ['ip', 'body.deviceId'], key: 'biometric-login', limit: 10, ttlSeconds: 300 })
  @ApiOkResponse({ type: AuthTokenResponseDto })
  loginBiometric(@Body() input: BiometricLoginDto) {
    return this.authService.biometricLogin(input);
  }

  @Post('biometric/revoke')
  @ApiBearerAuth()
  revokeBiometric(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: BiometricRevokeDto,
  ) {
    return this.authService.revokeBiometric(user.id, input);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOkResponse({ description: 'Returns current authenticated user payload.' })
  me(@CurrentUser() user: AuthenticatedUser | undefined) {
    return this.authService.me(user!.id);
  }
}
