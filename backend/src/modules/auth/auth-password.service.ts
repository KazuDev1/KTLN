import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import { normalizeVietnamesePhoneNumber } from '@common/utils/phone-number.util';
import type { IdentityProviderClient } from '@integrations/integration.types';
import { IDENTITY_PROVIDER } from '@integrations/integration.types';
import type { ChangePasswordDto } from '@modules/auth/dto/account-security.dto';
import type { PasswordResetConfirmDto } from '@modules/auth/dto/password-reset.dto';
import { User } from '@modules/users/schemas/user.schema';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomInt, randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { AuthIdentityService } from './auth-identity.service';
import {
  PASSWORD_RESET_OTP_MAX_FAILED_ATTEMPTS,
  PASSWORD_RESET_OTP_TTL_SECONDS,
} from './auth.constants';
import { PasswordResetOtpDeliveryService } from './password-reset-otp-delivery.service';
import { P2pDevelopmentCredential } from './schemas/p2p-development-credential.schema';
import { PasswordResetOtp } from './schemas/password-reset-otp.schema';
import { RefreshToken } from './schemas/refresh-token.schema';
@Injectable()
export class AuthPasswordService {
  constructor(
    @InjectModel(User.name)
    private readonly users: Model<User>,
    @Optional()
    @InjectModel(PasswordResetOtp.name)
    private readonly passwordResetOtps: Model<PasswordResetOtp> | undefined,
    @Inject(PasswordResetOtpDeliveryService)
    @Optional()
    private readonly passwordResetOtpDelivery:
      PasswordResetOtpDeliveryService | undefined,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
    private readonly identity: AuthIdentityService,
    @InjectModel(P2pDevelopmentCredential.name)
    private readonly developmentCredentials: Model<P2pDevelopmentCredential>,
    @InjectModel(RefreshToken.name)
    private readonly refreshTokens: Model<RefreshToken>,
    @Inject(IDENTITY_PROVIDER)
    private readonly identityProvider: IdentityProviderClient,
    private readonly config: ConfigService,
  ) {}

  async requestPasswordReset(phoneNumberInput: string) {
    const phoneNumber = normalizeVietnamesePhoneNumber(phoneNumberInput);
    const user = await this.users.findOne({ phoneNumber }).exec();
    const resetRequestId = randomUUID();
    const response = {
      expiresInSeconds: PASSWORD_RESET_OTP_TTL_SECONDS,
      resetRequestId,
      success: true,
    };

    // Keep the public response identical for unknown, inactive, and active
    // phone numbers so this endpoint cannot be used for account enumeration.
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      return response;
    }

    const passwordResetOtps = this.passwordResetOtps;
    const passwordResetOtpDelivery = this.passwordResetOtpDelivery;
    if (!passwordResetOtps || !passwordResetOtpDelivery) {
      throw new AppException(ErrorCode.PASSWORD_RESET_UNAVAILABLE);
    }

    const now = new Date();
    const otp = this.passwordResetOtpValue();
    const expiresAt = new Date(
      now.getTime() + PASSWORD_RESET_OTP_TTL_SECONDS * 1000,
    );
    await passwordResetOtps.updateMany(
      { usedAt: null, userId: user.id },
      { $set: { usedAt: now } },
    );
    const request = await passwordResetOtps.create({
      expiresAt,
      otpHash: await this.passwordHasher.hash(otp),
      phoneNumberHash: this.hashPhoneNumber(phoneNumber),
      requestId: resetRequestId,
      userId: user.id,
    });

    try {
      await passwordResetOtpDelivery.deliver({
        expiresInSeconds: PASSWORD_RESET_OTP_TTL_SECONDS,
        otp,
        phoneNumber,
        resetRequestId,
      });
    } catch {
      await passwordResetOtps.updateOne(
        { id: request.id, usedAt: null },
        { $set: { deliveryFailedAt: new Date(), usedAt: new Date() } },
      );
      await this.identity.audit(
        user.id,
        'PASSWORD_RESET_OTP_DELIVERY_FAILED',
        'P2P_USER',
        user.id,
        'FAILED',
      );
      return response;
    }

    await this.identity.audit(
      user.id,
      'PASSWORD_RESET_OTP_REQUESTED',
      'P2P_USER',
      user.id,
      'SUCCESS',
      resetRequestId,
    );
    return response;
  }

  async resetPassword(input: PasswordResetConfirmDto) {
    if (input.password !== input.confirmPassword) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Mật khẩu xác nhận không khớp',
      });
    }
    const phoneNumber = normalizeVietnamesePhoneNumber(input.phoneNumber);
    const passwordResetOtps = this.passwordResetOtps;
    if (!passwordResetOtps) {
      throw new AppException(ErrorCode.PASSWORD_RESET_UNAVAILABLE);
    }
    const now = new Date();
    const resetOtp = await passwordResetOtps
      .findOne({
        expiresAt: { $gt: now },
        phoneNumberHash: this.hashPhoneNumber(phoneNumber),
        requestId: input.resetRequestId,
        usedAt: null,
      })
      .select('+otpHash')
      .exec();
    if (!resetOtp) {
      throw new AppException(ErrorCode.INVALID_OTP);
    }

    const attempted = await passwordResetOtps
      .findOneAndUpdate(
        {
          expiresAt: { $gt: now },
          failedAttempts: { $lt: PASSWORD_RESET_OTP_MAX_FAILED_ATTEMPTS },
          id: resetOtp.id,
          usedAt: null,
        },
        [
          {
            $set: {
              failedAttempts: {
                $add: [{ $ifNull: ['$failedAttempts', 0] }, 1],
              },
            },
          },
          {
            $set: {
              usedAt: {
                $cond: [
                  {
                    $gte: [
                      '$failedAttempts',
                      PASSWORD_RESET_OTP_MAX_FAILED_ATTEMPTS,
                    ],
                  },
                  now,
                  '$usedAt',
                ],
              },
            },
          },
        ],
        { updatePipeline: true, returnDocument: 'after' },
      )
      .select('+otpHash')
      .exec();
    if (
      !attempted ||
      !(await this.passwordHasher.compare(input.otpCode, attempted.otpHash))
    ) {
      if (attempted) {
        await this.identity.audit(
          attempted.userId,
          'PASSWORD_RESET_OTP_VERIFICATION_FAILED',
          'P2P_USER',
          attempted.userId,
          'FAILED',
          input.resetRequestId,
        );
      }
      throw new AppException(ErrorCode.INVALID_OTP);
    }

    const consumed = await passwordResetOtps.updateOne(
      { expiresAt: { $gt: now }, id: attempted.id, usedAt: null },
      { $set: { usedAt: new Date() } },
    );
    if (consumed.modifiedCount !== 1 && attempted.usedAt === null) {
      throw new AppException(ErrorCode.INVALID_OTP);
    }

    const user = await this.users
      .findOne({
        enabled: true,
        id: attempted.userId,
        phoneNumber,
        status: 'ACTIVE',
      })
      .exec();
    if (!user) {
      throw new AppException(ErrorCode.INVALID_OTP);
    }

    if (this.identity.usesDevelopmentIdentity()) {
      await this.developmentCredentials.updateOne(
        { userId: user.id },
        {
          $set: {
            passwordHash: await this.passwordHasher.hash(input.password),
          },
          $setOnInsert: { id: randomUUID(), userId: user.id },
        },
        { runValidators: true, upsert: true },
      );
      await this.refreshTokens.updateMany(
        { revokedAt: null, userId: user.id },
        { $set: { revokedAt: new Date() } },
      );
    } else {
      if (!user.keycloakUserId) {
        throw new AppException(ErrorCode.PASSWORD_RESET_UNAVAILABLE);
      }
      await this.identityProvider.resetPassword(
        user.keycloakUserId,
        input.password,
      );
      await this.identityProvider.logoutAllSessions(user.keycloakUserId);
    }

    await this.users.updateOne(
      { id: user.id },
      { $inc: { securityVersion: 1 } },
    );

    await this.identity.audit(
      user.id,
      'PASSWORD_RESET_COMPLETED',
      'P2P_USER',
      user.id,
      'SUCCESS',
      input.resetRequestId,
    );
    return { success: true };
  }

  async changePassword(userId: string, input: ChangePasswordDto) {
    if (input.newPassword !== input.confirmPassword) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Mật khẩu xác nhận không khớp',
      });
    }
    const user = await this.identity.requireCurrentPassword(
      userId,
      input.currentPassword,
    );
    if (this.identity.usesDevelopmentIdentity()) {
      await this.developmentCredentials.updateOne(
        { userId },
        {
          $set: {
            passwordHash: await this.passwordHasher.hash(input.newPassword),
          },
        },
      );
      await this.refreshTokens.updateMany(
        { revokedAt: null, userId },
        { $set: { revokedAt: new Date() } },
      );
    } else {
      if (!user.keycloakUserId) {
        throw new AppException(ErrorCode.PASSWORD_CHANGE_UNAVAILABLE);
      }
      await this.identityProvider.resetPassword(
        user.keycloakUserId,
        input.newPassword,
      );
      await this.identityProvider.logoutAllSessions(user.keycloakUserId);
    }
    await this.users.updateOne(
      { id: userId },
      { $inc: { securityVersion: 1 } },
    );
    await this.identity.audit(
      userId,
      'PASSWORD_CHANGED',
      'P2P_USER',
      userId,
      'SUCCESS',
    );
    return { success: true };
  }

  private passwordResetOtpValue(): string {
    if (this.config.get<boolean>('auth.testOtpEnabled') === true) {
      const testOtp = this.config.get<string>('auth.testOtpValue');
      if (!testOtp || !/^\d{6}$/.test(testOtp)) {
        throw new AppException(ErrorCode.PASSWORD_RESET_UNAVAILABLE);
      }
      return testOtp;
    }
    return randomInt(0, 1_000_000).toString().padStart(6, '0');
  }

  private hashPhoneNumber(phoneNumber: string): string {
    return createHash('sha256').update(phoneNumber).digest('hex');
  }
}
