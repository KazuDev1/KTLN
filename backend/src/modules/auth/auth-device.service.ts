import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import type { IdentityProviderClient } from '@integrations/integration.types';
import { IDENTITY_PROVIDER } from '@integrations/integration.types';
import type { SetTransactionPinDto } from '@modules/auth/dto/account-security.dto';
import { User } from '@modules/users/schemas/user.schema';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'crypto';
import { Model } from 'mongoose';
import { AuthIdentityService } from './auth-identity.service';
import { AuthSessionService } from './auth-session.service';
import {
  TRANSACTION_PIN_LOCKOUT_MS,
  TRANSACTION_PIN_MAX_FAILED_ATTEMPTS,
} from './auth.constants';
import { UserDevice } from './schemas/user-device.schema';
@Injectable()
export class AuthDeviceService {
  constructor(
    private readonly identity: AuthIdentityService,
    @InjectModel(User.name)
    private readonly users: Model<User>,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
    @InjectModel(UserDevice.name)
    private readonly userDevices: Model<UserDevice>,
    private readonly authSession: AuthSessionService,
    @Inject(IDENTITY_PROVIDER)
    private readonly identityProvider: IdentityProviderClient,
  ) {}

  async setTransactionPin(userId: string, input: SetTransactionPinDto) {
    if (input.pin !== input.confirmPin) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Mã PIN xác nhận không khớp',
      });
    }
    await this.identity.requireCurrentPassword(userId, input.currentPassword);
    await this.users.updateOne(
      { id: userId },
      {
        $set: {
          transactionPinHash: await this.passwordHasher.hash(input.pin),
          transactionPinFailedAttempts: 0,
          transactionPinLockedUntil: null,
        },
        $inc: { securityVersion: 1 },
      },
    );
    await this.identity.audit(
      userId,
      'TRANSACTION_PIN_SET',
      'P2P_USER',
      userId,
      'SUCCESS',
    );
    return { success: true };
  }

  async verifyTransactionPin(userId: string, pin: string) {
    const user = await this.users
      .findOne({ id: userId })
      .select('+transactionPinHash')
      .exec();
    if (!user?.transactionPinHash) {
      throw new AppException(ErrorCode.TRANSACTION_PIN_NOT_CONFIGURED);
    }
    if (
      user.transactionPinLockedUntil &&
      user.transactionPinLockedUntil.getTime() > Date.now()
    ) {
      throw new AppException(ErrorCode.TRANSACTION_PIN_LOCKED);
    }

    const valid = await this.passwordHasher.compare(
      pin,
      user.transactionPinHash,
    );
    if (valid) {
      await this.users.updateOne(
        { id: userId },
        {
          $set: {
            transactionPinFailedAttempts: 0,
            transactionPinLockedUntil: null,
          },
        },
      );
      return { valid: true };
    }

    const now = new Date();
    const lockedUntil = new Date(now.getTime() + TRANSACTION_PIN_LOCKOUT_MS);
    const failedUser = await this.users.findOneAndUpdate(
      {
        id: userId,
        transactionPinFailedAttempts: {
          $lt: TRANSACTION_PIN_MAX_FAILED_ATTEMPTS,
        },
        transactionPinHash: user.transactionPinHash,
        $or: [
          { transactionPinLockedUntil: null },
          { transactionPinLockedUntil: { $lte: now } },
        ],
      },
      [
        {
          $set: {
            transactionPinFailedAttempts: {
              $add: [{ $ifNull: ['$transactionPinFailedAttempts', 0] }, 1],
            },
          },
        },
        {
          $set: {
            transactionPinFailedAttempts: {
              $cond: [
                {
                  $gte: [
                    '$transactionPinFailedAttempts',
                    TRANSACTION_PIN_MAX_FAILED_ATTEMPTS,
                  ],
                },
                0,
                '$transactionPinFailedAttempts',
              ],
            },
            transactionPinLockedUntil: {
              $cond: [
                {
                  $gte: [
                    '$transactionPinFailedAttempts',
                    TRANSACTION_PIN_MAX_FAILED_ATTEMPTS,
                  ],
                },
                lockedUntil,
                null,
              ],
            },
          },
        },
      ],
      { updatePipeline: true, returnDocument: 'after' },
    );
    const isLocked =
      !failedUser ||
      (failedUser.transactionPinLockedUntil !== null &&
        failedUser.transactionPinLockedUntil.getTime() > now.getTime());
    throw new AppException(
      isLocked
        ? ErrorCode.TRANSACTION_PIN_LOCKED
        : ErrorCode.TRANSACTION_PIN_INVALID,
    );
  }

  async enrollBiometric(
    userId: string,
    input: import('@modules/auth/dto/biometric.dto').BiometricEnrollDto,
  ) {
    const credential = randomBytes(64).toString('hex');
    const biometricTokenHash = await this.passwordHasher.hash(credential);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 90);

    await this.userDevices.updateOne(
      { deviceId: input.deviceId, userId },
      {
        $set: {
          biometricEnabled: true,
          biometricTokenHash,
          deviceName: input.deviceName ?? null,
          expiresAt,
          platform: input.platform ?? null,
          revokedAt: null,
        },
      },
      { upsert: true },
    );

    await this.identity.audit(
      userId,
      'BIOMETRIC_ENROLLED',
      'P2P_USER',
      userId,
      'SUCCESS',
    );
    return { biometricCredential: credential };
  }

  async biometricLogin(
    input: import('@modules/auth/dto/biometric.dto').BiometricLoginDto,
  ) {
    const device = await this.userDevices
      .findOne({
        biometricEnabled: true,
        deviceId: input.deviceId,
        revokedAt: null,
      })
      .select('+biometricTokenHash')
      .exec();

    if (!device || !device.expiresAt || device.expiresAt < new Date()) {
      throw this.identity.invalidCredentials();
    }

    if (
      !device.biometricTokenHash ||
      !(await this.passwordHasher.compare(
        input.credential,
        device.biometricTokenHash,
      ))
    ) {
      await this.identity.audit(
        null,
        'BIOMETRIC_LOGIN_FAILED',
        'DEVICE',
        input.deviceId,
        'FAILED',
      );
      throw this.identity.invalidCredentials();
    }

    const user = await this.users.findOne({ id: device.userId }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw this.identity.invalidCredentials();
    }

    await this.userDevices.updateOne(
      { _id: device._id },
      { $set: { lastUsedAt: new Date() } },
    );
    await this.users.updateOne(
      { id: user.id },
      { $set: { lastLoginAt: new Date() } },
    );
    await this.identity.audit(
      user.id,
      'BIOMETRIC_LOGIN',
      'P2P_USER',
      user.id,
      'SUCCESS',
    );

    if (this.identity.usesDevelopmentIdentity()) {
      return this.authSession.issueTokenPair(user);
    }
    const keycloakTokens = await this.identityProvider
      .authenticateUser({
        password: 'NO_PASSWORD_REQUIRED_FOR_BIOMETRIC',
        phoneNumber: user.phoneNumber,
      })
      .catch(() => null);
    if (!keycloakTokens) {
      throw new AppException(ErrorCode.BIOMETRIC_LOGIN_UNAVAILABLE);
    }
    return this.identity.keycloakTokenResponse(user, keycloakTokens);
  }

  async revokeBiometric(
    userId: string,
    input: import('@modules/auth/dto/biometric.dto').BiometricRevokeDto,
  ) {
    await this.userDevices.updateOne(
      { deviceId: input.deviceId, userId },
      { $set: { biometricEnabled: false, revokedAt: new Date() } },
    );
    await this.identity.audit(
      userId,
      'BIOMETRIC_REVOKED',
      'P2P_USER',
      userId,
      'SUCCESS',
    );
    return { success: true };
  }
}
