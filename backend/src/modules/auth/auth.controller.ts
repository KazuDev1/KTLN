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
} from './dto/account-security.dto';
import { ConfirmSmartOtpDto, VerifySmartOtpDto } from './dto/smart-otp.dto';
import {
  BiometricEnrollDto,
  BiometricLoginDto,
  BiometricRevokeDto,
} from './dto/biometric.dto';
import { RegisterDto } from './dto/register.dto';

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
  requestPasswordReset(@Body() input: PasswordResetRequestDto) {
    return this.authService.requestPasswordReset(input.phoneNumber);
  }

  @Public()
  @Post('password-reset/confirm')
  confirmPasswordReset(@Body() input: PasswordResetConfirmDto) {
    return this.authService.resetPassword(input);
  }

  @Public()
  @Post('login')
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

  @Post('smart-otp/activate')
  @ApiBearerAuth()
  activateSmartOtp(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.activateSmartOtp(user.id);
  }

  @Post('smart-otp/activate/confirm')
  @ApiBearerAuth()
  confirmSmartOtpActivation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: ConfirmSmartOtpDto,
  ) {
    return this.authService.confirmSmartOtpActivation(user.id, input);
  }

  @Post('smart-otp/verify')
  @ApiBearerAuth()
  verifySmartOtp(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: VerifySmartOtpDto,
  ) {
    return this.authService.verifySmartOtp(user.id, input);
  }

  @Post('smart-otp/disable')
  @ApiBearerAuth()
  disableSmartOtp(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.disableSmartOtp(user.id);
  }

  @Post('biometric/enroll')
  @ApiBearerAuth()
  enrollBiometric(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: BiometricEnrollDto,
  ) {
    return this.authService.enrollBiometric(user.id, input);
  }

  @Public()
  @Post('biometric/login')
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
