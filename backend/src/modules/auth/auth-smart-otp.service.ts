import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decryptAes256Gcm, encryptAes256Gcm } from '@common/utils/aes-256-gcm';
import { generateTotpSecret, verifyTotp } from '@common/utils/totp';
import type { VerifySmartOtpDto } from '@modules/auth/dto/smart-otp.dto';
import { User } from '@modules/users/schemas/user.schema';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { AuthIdentityService } from './auth-identity.service';
import {
  SMART_OTP_LOCKOUT_MS,
  SMART_OTP_MAX_FAILED_ATTEMPTS,
} from './auth.constants';
import { SmartOtpCredential } from './schemas/smart-otp-credential.schema';
@Injectable()
export class AuthSmartOtpService {
  constructor(
    @InjectModel(User.name)
    private readonly users: Model<User>,
    @InjectModel(SmartOtpCredential.name)
    private readonly smartOtpCredentials: Model<SmartOtpCredential>,
    private readonly identity: AuthIdentityService,
    private readonly config: ConfigService,
  ) {}

  async securityStatus(userId: string) {
    const [user, smartOtp] = await Promise.all([
      this.users.findOne({ id: userId }).select('+transactionPinHash').exec(),
      this.smartOtpCredentials.findOne({ userId }).select('status').exec(),
    ]);
    if (!user) throw this.identity.invalidCredentials();
    const smartOtpEnabled = smartOtp?.status === 'ACTIVE';
    return {
      enabled: smartOtpEnabled,
      smartOtpEnabled,
      transactionPinConfigured: !!user.transactionPinHash,
    };
  }

  async activateSmartOtp(userId: string, currentPassword: string) {
    await this.identity.requireCurrentPassword(userId, currentPassword);
    const existing = await this.smartOtpCredentials
      .findOne({ userId })
      .select('+secretEncrypted algorithm digits period status')
      .exec();

    if (existing) {
      const secret = decryptAes256Gcm(
        existing.secretEncrypted,
        this.smartOtpEncryptionKey(),
      );

      // Older records may still be PENDING or DISABLED. Promote that one
      // account-owned credential in place; never generate a second secret.
      if (String(existing.status) !== 'ACTIVE') {
        const activated = await this.smartOtpCredentials
          .findOneAndUpdate(
            { userId },
            {
              $set: {
                activatedAt: existing.activatedAt ?? new Date(),
                failedAttempts: 0,
                lockedUntil: null,
                status: 'ACTIVE',
              },
            },
            { returnDocument: 'after' },
          )
          .exec();
        if (activated) {
          await this.users.updateOne(
            { id: userId },
            { $inc: { securityVersion: 1 } },
          );
          await this.identity.audit(
            userId,
            'SMART_OTP_ACTIVATED',
            'SMART_OTP_CREDENTIAL',
            userId,
            'SUCCESS',
          );
        }
      }
      return this.smartOtpActivationResponse(existing, secret);
    }

    const secret = generateTotpSecret();
    const encryptedSecret = encryptAes256Gcm(
      secret,
      this.smartOtpEncryptionKey(),
    );
    try {
      await this.smartOtpCredentials.create({
        activatedAt: new Date(),
        algorithm: 'SHA1',
        digits: 6,
        failedAttempts: 0,
        lastUsedTimeStep: null,
        lastVerifiedAt: null,
        lockedUntil: null,
        period: 30,
        secretEncrypted: encryptedSecret,
        status: 'ACTIVE',
        userId,
      });
    } catch (error) {
      // Another request may have created the unique user-owned credential
      // between the read and the insert. Return that credential unchanged.
      if (this.identity.isDuplicateKeyError(error)) {
        const raced = await this.smartOtpCredentials
          .findOne({ userId })
          .select('+secretEncrypted algorithm digits period status')
          .exec();
        if (raced) return this.smartOtpActivationResponse(raced);
      }
      throw error;
    }

    await this.users.updateOne(
      { id: userId },
      { $inc: { securityVersion: 1 } },
    );
    await this.identity.audit(
      userId,
      'SMART_OTP_ACTIVATED',
      'SMART_OTP_CREDENTIAL',
      userId,
      'SUCCESS',
    );
    return this.smartOtpActivationResponse(undefined, secret);
  }

  private smartOtpActivationResponse(
    credential: SmartOtpCredential | undefined,
    secret?: string,
  ) {
    return {
      status: 'ACTIVE' as const,
      secret:
        secret ??
        decryptAes256Gcm(
          credential!.secretEncrypted,
          this.smartOtpEncryptionKey(),
        ),
      algorithm: credential?.algorithm ?? 'SHA1',
      digits: credential?.digits ?? 6,
      period: credential?.period ?? 30,
    };
  }

  async verifySmartOtp(userId: string, input: VerifySmartOtpDto) {
    const credential = await this.smartOtpCredentials
      .findOne({ status: 'ACTIVE', userId })
      .select('+secretEncrypted')
      .exec();
    if (!credential) {
      throw new AppException(ErrorCode.SMART_OTP_NOT_ACTIVE);
    }
    this.assertSmartOtpNotLocked(credential.lockedUntil);

    const matchedStep = verifyTotp(
      input.otp,
      decryptAes256Gcm(
        credential.secretEncrypted,
        this.smartOtpEncryptionKey(),
      ),
      {
        algorithm: credential.algorithm as 'SHA1' | 'SHA256' | 'SHA512',
        digits: credential.digits,
        period: credential.period,
        window: 1,
      },
    );
    if (matchedStep === null) {
      await this.recordSmartOtpFailure(
        credential,
        'SMART_OTP_VERIFICATION_FAILED',
      );
      throw new AppException(ErrorCode.SMART_OTP_INVALID);
    }

    const verificationReference = randomUUID();

    const accepted = await this.smartOtpCredentials
      .findOneAndUpdate(
        {
          status: 'ACTIVE',
          userId,
          $or: [
            { lastUsedTimeStep: null },
            { lastUsedTimeStep: { $lt: matchedStep } },
          ],
        },
        {
          $set: {
            failedAttempts: 0,
            lastUsedTimeStep: matchedStep,
            lastVerifiedAt: new Date(),
            lockedUntil: null,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!accepted) {
      await this.identity.audit(
        userId,
        'SMART_OTP_REPLAY_REJECTED',
        'SMART_OTP_CREDENTIAL',
        userId,
        'FAILED',
        verificationReference,
      );
      throw new AppException(ErrorCode.SMART_OTP_REPLAYED);
    }

    await this.identity.audit(
      userId,
      'SMART_OTP_VERIFIED',
      'SMART_OTP_CREDENTIAL',
      userId,
      'SUCCESS',
      verificationReference,
    );
    return { valid: true, verificationReference };
  }

  private smartOtpEncryptionKey(): string {
    const key = this.config.get<string>('auth.smartOtpEncryptionKey');
    if (!key) {
      throw new AppException(ErrorCode.SMART_OTP_UNAVAILABLE);
    }
    return key;
  }

  private assertSmartOtpNotLocked(lockedUntil: Date | null): void {
    if (lockedUntil && lockedUntil > new Date()) {
      throw new AppException(ErrorCode.SMART_OTP_LOCKED);
    }
  }

  private async recordSmartOtpFailure(
    credential: SmartOtpCredential,
    auditAction: string,
  ): Promise<void> {
    const now = new Date();
    const lockedUntil = new Date(now.getTime() + SMART_OTP_LOCKOUT_MS);
    const failedCredential = await this.smartOtpCredentials
      .findOneAndUpdate(
        {
          failedAttempts: { $lt: SMART_OTP_MAX_FAILED_ATTEMPTS },
          id: credential.id,
          status: credential.status,
          $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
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
              failedAttempts: {
                $cond: [
                  { $gte: ['$failedAttempts', SMART_OTP_MAX_FAILED_ATTEMPTS] },
                  0,
                  '$failedAttempts',
                ],
              },
              lockedUntil: {
                $cond: [
                  { $gte: ['$failedAttempts', SMART_OTP_MAX_FAILED_ATTEMPTS] },
                  lockedUntil,
                  null,
                ],
              },
            },
          },
        ],
        { updatePipeline: true, returnDocument: 'after' },
      )
      .exec();
    if (!failedCredential) {
      throw new AppException(ErrorCode.SMART_OTP_LOCKED);
    }
    await this.identity.audit(
      credential.userId,
      auditAction,
      'SMART_OTP_CREDENTIAL',
      credential.userId,
      'FAILED',
    );
    if (
      failedCredential.lockedUntil &&
      failedCredential.lockedUntil.getTime() > now.getTime()
    ) {
      throw new AppException(ErrorCode.SMART_OTP_LOCKED);
    }
  }
}
