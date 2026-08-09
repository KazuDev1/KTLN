import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Public } from '@common/decorators/public.decorator';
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
import { ChangePasswordDto, SetTransactionPinDto } from './dto/account-security.dto';
import { ConfirmSmartOtpDto, VerifySmartOtpDto } from './dto/smart-otp.dto';
import { BiometricEnrollDto, BiometricLoginDto, BiometricRevokeDto } from './dto/biometric.dto';
import { RegisterDto } from '@modules/p2p-auth/dto/register.dto';
import { P2pAuthService } from '@modules/p2p-auth/p2p-auth.service';

@ApiTags('Auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly p2pAuthService: P2pAuthService,
  ) {}

  @Public()
  @Post('register')
  register(@Body() input: RegisterDto) {
    return this.p2pAuthService.register(input);
  }

  @Public()
  @Post('firebase/login')
  firebaseLogin(@Body() input: FirebaseLoginDto) {
    return this.p2pAuthService.firebaseLogin(input.idToken);
  }

  @Public()
  @Post('password-reset/request')
  requestPasswordReset(@Body() input: PasswordResetRequestDto) {
    return this.p2pAuthService.requestPasswordReset(input.phoneNumber);
  }

  @Public()
  @Post('password-reset/confirm')
  confirmPasswordReset(@Body() input: PasswordResetConfirmDto) {
    return this.p2pAuthService.resetPassword(input);
  }

  @Public()
  @Post('login')
  @ApiOkResponse({ type: AuthTokenResponseDto })
  login(@Body() input: LoginDto) {
    return input.phoneNumber
      ? this.p2pAuthService.login({
          password: input.password,
          phoneNumber: input.phoneNumber,
        })
      : this.authService.login(input as LoginDto & { email: string });
  }

  @Public()
  @Post('refresh')
  @ApiOkResponse({ type: AuthTokenResponseDto })
  async refresh(@Body() input: RefreshTokenDto) {
    try {
      return await this.p2pAuthService.refresh(input.refreshToken);
    } catch {
      return this.authService.refresh(input.refreshToken);
    }
  }

  @Public()
  @Post('logout')
  logout(@Body() input: RefreshTokenDto) {
    return this.p2pAuthService.logout(input.refreshToken);
  }

  @Post('logout-all')
  @ApiBearerAuth()
  logoutAll(@CurrentUser() user: AuthenticatedUser) {
    return this.p2pAuthService.logoutAll(user.id);
  }

  @Get('security/status')
  @ApiBearerAuth()
  securityStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.p2pAuthService.securityStatus(user.id);
  }

  @Post('change-password')
  @ApiBearerAuth()
  changePassword(@CurrentUser() user: AuthenticatedUser, @Body() input: ChangePasswordDto) {
    return this.p2pAuthService.changePassword(user.id, input);
  }

  @Post('transaction-pin')
  @ApiBearerAuth()
  setTransactionPin(@CurrentUser() user: AuthenticatedUser, @Body() input: SetTransactionPinDto) {
    return this.p2pAuthService.setTransactionPin(user.id, input);
  }

  @Post('smart-otp/activate')
  @ApiBearerAuth()
  activateSmartOtp(@CurrentUser() user: AuthenticatedUser) {
    return this.p2pAuthService.activateSmartOtp(user.id);
  }

  @Post('smart-otp/activate/confirm')
  @ApiBearerAuth()
  confirmSmartOtpActivation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: ConfirmSmartOtpDto,
  ) {
    return this.p2pAuthService.confirmSmartOtpActivation(user.id, input);
  }

  @Post('smart-otp/verify')
  @ApiBearerAuth()
  verifySmartOtp(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: VerifySmartOtpDto,
  ) {
    return this.p2pAuthService.verifySmartOtp(user.id, input);
  }

  @Post('smart-otp/disable')
  @ApiBearerAuth()
  disableSmartOtp(@CurrentUser() user: AuthenticatedUser) {
    return this.p2pAuthService.disableSmartOtp(user.id);
  }

  @Post('biometric/enroll')
  @ApiBearerAuth()
  enrollBiometric(@CurrentUser() user: AuthenticatedUser, @Body() input: BiometricEnrollDto) {
    return this.p2pAuthService.enrollBiometric(user.id, input);
  }

  @Public()
  @Post('biometric/login')
  @ApiOkResponse({ type: AuthTokenResponseDto })
  loginBiometric(@Body() input: BiometricLoginDto) {
    return this.p2pAuthService.biometricLogin(input);
  }

  @Post('biometric/revoke')
  @ApiBearerAuth()
  revokeBiometric(@CurrentUser() user: AuthenticatedUser, @Body() input: BiometricRevokeDto) {
    return this.p2pAuthService.revokeBiometric(user.id, input);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOkResponse({ description: 'Returns current authenticated user payload.' })
  me(@CurrentUser() user: AuthenticatedUser | undefined) {
    return user?.phoneNumber ? this.p2pAuthService.me(user.id) : user;
  }
}
