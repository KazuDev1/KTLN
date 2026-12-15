import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import { normalizeVietnamesePhoneNumber } from '@common/utils/phone-number.util';
import type {
  IdentityProviderClient,
  IdentityTokenSet,
} from '@integrations/integration.types';
import { IDENTITY_PROVIDER } from '@integrations/integration.types';
import type {
  ChangePasswordDto,
  SetTransactionPinDto,
} from '@modules/auth/dto/account-security.dto';
import type { PasswordResetConfirmDto } from '@modules/auth/dto/password-reset.dto';
import type { VerifySmartOtpDto } from '@modules/auth/dto/smart-otp.dto';
import { FirebaseAuthService } from '@modules/firebase/firebase-auth.service';
import { User, UserDocument } from '@modules/users/schemas/user.schema';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuthDeviceService } from './auth-device.service';
import { AuthIdentityService } from './auth-identity.service';
import { AuthPasswordService } from './auth-password.service';
import { AuthRegistrationService } from './auth-registration.service';
import { AuthSessionService } from './auth-session.service';
import { AuthSmartOtpService } from './auth-smart-otp.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { P2pDevelopmentCredential } from './schemas/p2p-development-credential.schema';

@Injectable()
export class AuthService {
  constructor(
    private readonly identity: AuthIdentityService,
    private readonly authRegistration: AuthRegistrationService,
    private readonly authPassword: AuthPasswordService,
    private readonly authSmartOtp: AuthSmartOtpService,
    private readonly authDevice: AuthDeviceService,
    private readonly authSession: AuthSessionService,
    private readonly config: ConfigService,
    @InjectModel(User.name)
    private readonly users: Model<User>,
    @InjectModel(P2pDevelopmentCredential.name)
    private readonly developmentCredentials: Model<P2pDevelopmentCredential>,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
    @Inject(IDENTITY_PROVIDER)
    private readonly identityProvider: IdentityProviderClient,
    private readonly firebaseAuthService: FirebaseAuthService,
  ) {}

  register(input: RegisterDto) {
    return this.authRegistration.register(input);
  }

  async firebaseLogin(idToken: string) {
    const identity =
      await this.firebaseAuthService.verifyFirebaseToken(idToken);
    let user = await this.users
      .findOne({
        $or: [
          { firebaseUid: identity.firebaseUid },
          { phoneNumber: identity.phoneNumber },
        ],
      })
      .exec();

    if (!user) {
      user = await this.users.create({
        firebaseUid: identity.firebaseUid,
        fullName: identity.phoneNumber,
        phoneNumber: identity.phoneNumber,
        phoneVerified: true,
      });
    } else if (user.firebaseUid && user.firebaseUid !== identity.firebaseUid) {
      throw new AppException(ErrorCode.FIREBASE_TOKEN_INVALID, {
        message: 'Firebase user does not match this account',
      });
    } else if (!user.firebaseUid || !user.phoneVerified) {
      user = await this.users
        .findOneAndUpdate(
          { id: user.id },
          {
            $set: {
              firebaseUid: identity.firebaseUid,
              phoneVerified: true,
            },
          },
          { returnDocument: 'after' },
        )
        .orFail()
        .exec();
    }

    if (user.status === 'PENDING_REGISTRATION') {
      return { phoneNumber: user.phoneNumber, registrationRequired: true };
    }
    if (!user.enabled || user.status !== 'ACTIVE') {
      throw this.identity.invalidCredentials();
    }
    await this.users.updateOne(
      { id: user.id },
      { $set: { lastLoginAt: new Date() } },
    );
    await this.identity.audit(
      user.id,
      'FIREBASE_LOGIN',
      'P2P_USER',
      user.id,
      'SUCCESS',
    );
    return this.issueTokenPair(user);
  }

  requestPasswordReset(phoneNumberInput: string) {
    return this.authPassword.requestPasswordReset(phoneNumberInput);
  }

  resetPassword(input: PasswordResetConfirmDto) {
    return this.authPassword.resetPassword(input);
  }

  securityStatus(userId: string) {
    return this.authSmartOtp.securityStatus(userId);
  }

  activateSmartOtp(userId: string, currentPassword: string) {
    return this.authSmartOtp.activateSmartOtp(userId, currentPassword);
  }

  verifySmartOtp(userId: string, input: VerifySmartOtpDto) {
    return this.authSmartOtp.verifySmartOtp(userId, input);
  }
  changePassword(userId: string, input: ChangePasswordDto) {
    return this.authPassword.changePassword(userId, input);
  }

  setTransactionPin(userId: string, input: SetTransactionPinDto) {
    return this.authDevice.setTransactionPin(userId, input);
  }

  verifyTransactionPin(userId: string, pin: string) {
    return this.authDevice.verifyTransactionPin(userId, pin);
  }

  enrollBiometric(
    userId: string,
    input: import('@modules/auth/dto/biometric.dto').BiometricEnrollDto,
  ) {
    return this.authDevice.enrollBiometric(userId, input);
  }

  biometricLogin(
    input: import('@modules/auth/dto/biometric.dto').BiometricLoginDto,
  ) {
    return this.authDevice.biometricLogin(input);
  }

  revokeBiometric(
    userId: string,
    input: import('@modules/auth/dto/biometric.dto').BiometricRevokeDto,
  ) {
    return this.authDevice.revokeBiometric(userId, input);
  }

  async login(input: LoginDto) {
    const phoneNumber = normalizeVietnamesePhoneNumber(input.phoneNumber);
    const user = await this.users.findOne({ phoneNumber }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw this.identity.invalidCredentials();
    }
    const usesDevelopmentIdentity =
      this.config.get<string>('integrations.identityProvider') ===
      'development';
    const credential = usesDevelopmentIdentity
      ? await this.developmentCredentials
          .findOne({ userId: user.id })
          .select('+passwordHash')
          .exec()
      : null;
    const keycloakTokens = usesDevelopmentIdentity
      ? null
      : await this.identityProvider.authenticateUser({
          password: input.password,
          phoneNumber: user.phoneNumber,
        });
    const validPassword = usesDevelopmentIdentity
      ? Boolean(
          credential &&
          (await this.passwordHasher.compare(
            input.password,
            credential.passwordHash,
          )),
        )
      : Boolean(
          keycloakTokens &&
          user.keycloakUserId &&
          keycloakTokens.subject === user.keycloakUserId,
        );
    if (!validPassword) {
      await this.identity.audit(
        user.id,
        'LOGIN',
        'P2P_USER',
        user.id,
        'FAILED',
      );
      throw this.identity.invalidCredentials();
    }
    await this.users.updateOne(
      { id: user.id },
      { $set: { lastLoginAt: new Date() } },
    );
    await this.identity.audit(user.id, 'LOGIN', 'P2P_USER', user.id, 'SUCCESS');
    return usesDevelopmentIdentity
      ? this.issueTokenPair(user)
      : this.identity.keycloakTokenResponse(
          user,
          keycloakTokens as IdentityTokenSet,
        );
  }

  validateAccessToken(token: string): Promise<{
    actorType: 'APP_USER' | 'STAFF';
    email?: string;
    permissions?: string[];
    phoneNumber?: string;
    role?: string;
    roles?: string[];
    status?: string;
    sub: string;
  }> {
    return this.authSession.validateAccessToken(token);
  }

  refresh(refreshToken: string) {
    return this.authSession.refresh(refreshToken);
  }

  logout(
    refreshToken?: string,
  ): Promise<{ message: string; success: boolean }> {
    return this.authSession.logout(refreshToken);
  }

  logoutAll(userId: string): Promise<{ success: boolean }> {
    return this.authSession.logoutAll(userId);
  }

  async me(userId: string) {
    const user = await this.users.findOne({ id: userId }).exec();
    if (!user) {
      throw new AppException(ErrorCode.INVALID_TOKEN);
    }
    return this.identity.safeUser(user);
  }
  private issueTokenPair(user: UserDocument) {
    return this.authSession.issueTokenPair(user);
  }
  tokenPayloadForKeycloakSubject(id: string) {
    return this.identity.tokenPayloadForKeycloakSubject(id);
  }
}
