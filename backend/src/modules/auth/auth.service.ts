import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes, randomInt, randomUUID } from 'crypto';
import { ClientSession, Model } from 'mongoose';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { normalizeVietnamesePhoneNumber } from '@common/utils/phone-number.util';
import { AuditLog } from '@infra/database/schemas/database.schemas';
import { RefreshToken } from './schemas/refresh-token.schema';
import { User, UserDocument } from '@modules/users/schemas/user.schema';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { InvestorProfile } from '../investor/schemas/investor-profile.schema';
import { P2pDevelopmentCredential } from './schemas/p2p-development-credential.schema';
import { RegistrationJob } from './schemas/registration-job.schema';
import { UserDevice } from './schemas/user-device.schema';
import { FineractClientMapping } from '../fineract/schemas/fineract-client.schema';
import { SavingsAccount } from '../fineract/schemas/savings-account.schema';
import { SmartOtpCredential } from './schemas/smart-otp-credential.schema';
import { PasswordResetOtp } from './schemas/password-reset-otp.schema';
import { RoleDefinition } from './schemas/role-definition.schema';
import { CustomerRoleCode } from '@infra/database/schemas/database.enums';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import {
  FINERACT_CLIENT,
  IDENTITY_PROVIDER,
} from '@integrations/integration.types';
import type {
  FineractClientApi,
  IdentityProviderClient,
  IdentityTokenSet,
} from '@integrations/integration.types';
import { FirebaseAuthService } from '@modules/firebase/firebase-auth.service';
import { KeycloakAccessTokenService } from '@integrations/keycloak-access-token.service';
import { StaffUser } from '@modules/staff/schemas/staff-user.schema';
import { LoginDto } from './dto/login.dto';
import { RegisterDto, RegistrationRole } from './dto/register.dto';
import type { PasswordResetConfirmDto } from '@modules/auth/dto/password-reset.dto';
import type {
  ChangePasswordDto,
  SetTransactionPinDto,
} from '@modules/auth/dto/account-security.dto';
import type {
  ConfirmSmartOtpDto,
  DisableSmartOtpDto,
  VerifySmartOtpDto,
} from '@modules/auth/dto/smart-otp.dto';
import { PermissionService } from './permission.service';
import { assertValidTestRegistrationOtp } from './registration-otp.policy';
import { decryptAes256Gcm, encryptAes256Gcm } from '@common/utils/aes-256-gcm';
import { generateTotpSecret, verifyTotp } from '@common/utils/totp';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { BankingService } from '@modules/banking/banking.service';
import { PasswordResetOtpDeliveryService } from './password-reset-otp-delivery.service';
import { staffPermissions } from '@modules/staff/constants/staff.constants';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const SMART_OTP_MAX_FAILED_ATTEMPTS = 5;
const SMART_OTP_LOCKOUT_MS = 5 * 60 * 1000;
const TRANSACTION_PIN_MAX_FAILED_ATTEMPTS = 5;
const TRANSACTION_PIN_LOCKOUT_MS = 5 * 60 * 1000;
const PASSWORD_RESET_OTP_MAX_FAILED_ATTEMPTS = 5;
const PASSWORD_RESET_OTP_TTL_SECONDS = 5 * 60;

@Injectable()
export class AuthService {
  constructor(
    private readonly config: ConfigService,
    private readonly jwtService: JwtService,
    private readonly transactions: TransactionManagerService,
    @InjectModel(User.name)
    private readonly users: Model<User>,
    @InjectModel(BorrowerProfile.name)
    private readonly borrowerProfiles: Model<BorrowerProfile>,
    @InjectModel(InvestorProfile.name)
    private readonly investorProfiles: Model<InvestorProfile>,
    @InjectModel(RegistrationJob.name)
    private readonly registrationJobs: Model<RegistrationJob>,
    @InjectModel(P2pDevelopmentCredential.name)
    private readonly developmentCredentials: Model<P2pDevelopmentCredential>,
    @InjectModel(RefreshToken.name)
    private readonly refreshTokens: Model<RefreshToken>,
    @InjectModel(AuditLog.name)
    private readonly auditLogs: Model<AuditLog>,
    @InjectModel(UserDevice.name)
    private readonly userDevices: Model<UserDevice>,
    @InjectModel(FineractClientMapping.name)
    private readonly fineractClients: Model<FineractClientMapping>,
    // Legacy read-only mapping kept for response compatibility. New bank
    // linking is owned exclusively by BankingService.
    @InjectModel(SavingsAccount.name)
    private readonly savingsAccounts: Model<SavingsAccount>,
    @InjectModel(SmartOtpCredential.name)
    private readonly smartOtpCredentials: Model<SmartOtpCredential>,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
    @Inject(IDENTITY_PROVIDER)
    private readonly identityProvider: IdentityProviderClient,
    @Inject(FINERACT_CLIENT) private readonly fineractClient: FineractClientApi,
    private readonly permissionService: PermissionService,
    private readonly firebaseAuthService: FirebaseAuthService,
    private readonly keycloakAccessTokens: KeycloakAccessTokenService,
    @Optional()
    @InjectModel(StaffUser.name)
    private readonly staffUsers?: Model<StaffUser>,
    @Optional()
    private readonly bankingService?: BankingService,
    @Optional()
    @InjectModel(PasswordResetOtp.name)
    private readonly passwordResetOtps?: Model<PasswordResetOtp>,
    @Optional()
    private readonly passwordResetOtpDelivery?: PasswordResetOtpDeliveryService,
  ) {}

  async register(input: RegisterDto) {
    assertValidTestRegistrationOtp({
      enabled: this.config.get<boolean>('auth.testOtpEnabled'),
      environment: this.config.get<string>('app.environment'),
      expectedOtp: this.config.get<string>('auth.testOtpValue'),
      providedOtp: input.otpCode,
    });
    this.validateRegistration(input);

    const phoneNumber = normalizeVietnamesePhoneNumber(input.phoneNumber);
    const registration = this.resolveRegistrationRoles(input);
    const existing = await this.users.findOne({ phoneNumber }).exec();
    const existingJob = existing
      ? await this.registrationJobs.findOne({ userId: existing.id }).exec()
      : null;

    if (existing && existing.status !== 'PENDING_REGISTRATION') {
      throw new AppException(ErrorCode.PHONE_ALREADY_REGISTERED);
    }
    if (existingJob?.status === 'COMPLETED') {
      throw new AppException(ErrorCode.PHONE_ALREADY_REGISTERED);
    }
    if (
      existingJob?.idempotencyKey &&
      existingJob.idempotencyKey !== input.idempotencyKey
    ) {
      throw new AppException(ErrorCode.REGISTRATION_ALREADY_IN_PROGRESS);
    }

    let user: UserDocument;
    try {
      user = await this.transactions.runInTransaction(async (session) => {
        const values = {
          dateOfBirth: input.dateOfBirth ?? null,
          email: input.email?.trim().toLowerCase() ?? null,
          fullName: input.fullName.trim(),
          phoneNumber,
          phoneVerified: true,
          primaryRole: registration.primaryRole,
          roles: registration.roles,
        };
        let current: UserDocument;
        if (existing) {
          current = await this.users
            .findOneAndUpdate(
              { id: existing.id },
              { $set: values },
              { returnDocument: 'after', runValidators: true, session },
            )
            .orFail()
            .exec();
        } else {
          current = new this.users(values);
          await current.save({ session });
        }
        await this.ensureRoleProfiles(session, current.id, registration.roles);
        return current;
      });
    } catch (error) {
      if (this.isDuplicateKeyError(error)) {
        throw new AppException(ErrorCode.PHONE_ALREADY_REGISTERED);
      }
      throw error;
    }

    const job = await this.registrationJobs
      .findOneAndUpdate(
        { userId: user.id },
        {
          $inc: { attemptCount: 1 },
          $set: {
            idempotencyKey: input.idempotencyKey ?? null,
            lastErrorCode: null,
          },
          $setOnInsert: {
            correlationId: randomUUID(),
            id: randomUUID(),
            userId: user.id,
          },
        },
        { returnDocument: 'after', runValidators: true, upsert: true },
      )
      .orFail()
      .exec();

    let provisionedIdentityId = user.keycloakUserId;
    try {
      const identity = provisionedIdentityId
        ? { id: provisionedIdentityId, phoneNumber }
        : await this.identityProvider.createUser({
            fullName: user.fullName,
            password: input.password,
            phoneNumber,
            roles: user.roles,
          });
      provisionedIdentityId = identity.id;

      await Promise.all([
        this.users.updateOne(
          { id: user.id },
          { $set: { keycloakUserId: identity.id } },
        ),
        this.registrationJobs.updateOne(
          { id: job.id },
          {
            $set: {
              keycloakUserId: identity.id,
              status: 'KEYCLOAK_CREATED',
            },
          },
        ),
      ]);

      const existingFineractClient = await this.fineractClients
        .findOne({ userId: user.id })
        .exec();
      const mappedCoreClient = existingFineractClient
        ? await this.fineractClient
            .getClientById(existingFineractClient.clientId)
            .catch(() => null)
        : null;
      let provisionedFineractClient = mappedCoreClient;
      if (!provisionedFineractClient) {
        provisionedFineractClient =
          await this.fineractClient.findClientByExternalId(user.id);
      }
      if (!provisionedFineractClient && existingFineractClient) {
        provisionedFineractClient =
          await this.fineractClient.findClientByPhoneNumber(phoneNumber);
      }
      if (!provisionedFineractClient) {
        provisionedFineractClient = await this.fineractClient.createClient({
          dateOfBirth: user.dateOfBirth ?? undefined,
          externalId: user.id,
          fullName: user.fullName,
          phoneNumber,
        });
      }

      const fineract = this.isFineractClientActive(provisionedFineractClient)
        ? provisionedFineractClient
        : {
            ...provisionedFineractClient,
            ...(await this.fineractClient.activateClient(
              provisionedFineractClient.id,
            )),
          };
      await this.registrationJobs.updateOne(
        { id: job.id },
        {
          $set: {
            fineractClientId: fineract.id,
            status: 'FINERACT_CREATED',
          },
        },
      );

      const savings =
        await this.bankingService?.ensureDefaultSavingsAccountForUser(user.id);
      if (!savings) {
        throw new AppException(ErrorCode.FINERACT_SAVINGS_PRODUCT_UNAVAILABLE);
      }
      await this.registrationJobs.updateOne(
        { id: job.id },
        {
          $set: {
            fineractSavingsAccountId: savings.id,
            status: 'FINERACT_SAVINGS_CREATED',
          },
        },
      );
      const updated = await this.transactions.runInTransaction(
        async (session) => {
          if (
            this.config.get<string>('integrations.identityProvider') ===
            'development'
          ) {
            await this.developmentCredentials.updateOne(
              { userId: user.id },
              {
                $set: {
                  passwordHash: await this.passwordHasher.hash(input.password),
                },
                $setOnInsert: { id: randomUUID(), userId: user.id },
              },
              { runValidators: true, session, upsert: true },
            );
          }
          await this.registrationJobs.updateOne(
            { id: job.id },
            {
              $set: {
                fineractClientId: fineract.id,
                fineractSavingsAccountId: savings.id,
                status: 'COMPLETED',
              },
            },
            { session },
          );

          await this.fineractClients.updateOne(
            { userId: user.id },
            {
              $set: {
                accountNo: fineract.accountNo ?? null,
                activatedAt: fineract.activatedAt ?? new Date(),
                clientId: fineract.id,
                externalId: fineract.externalId ?? user.id,
                officeId: fineract.officeId ?? null,
                status: fineract.status ?? 'ACTIVE',
                syncStatus: 'SYNCED',
                lastSyncedAt: new Date(),
              },
              $setOnInsert: { id: randomUUID() },
            },
            { session, upsert: true },
          );

          return this.users
            .findOneAndUpdate(
              { id: user.id },
              {
                $set: {
                  enabled: true,
                  phoneVerified: true,
                  status: 'ACTIVE',
                },
              },
              { returnDocument: 'after', session },
            )
            .orFail()
            .exec();
        },
      );

      await this.audit(
        null,
        'REGISTRATION_COMPLETED',
        'P2P_USER',
        updated.id,
        'SUCCESS',
        job.correlationId,
      );
      return await this.registrationResponse(updated);
    } catch (error) {
      await this.registrationJobs.updateOne(
        { id: job.id },
        {
          $set: {
            compensationRequired: Boolean(provisionedIdentityId),
            lastErrorCode: 'REGISTRATION_PROVISIONING_FAILED',
            status: 'FAILED',
          },
        },
      );
      await this.audit(
        null,
        'REGISTRATION_FAILED',
        'P2P_USER',
        user.id,
        'FAILED',
        job.correlationId,
      );
      if (error instanceof AppException) {
        throw error;
      }
      throw new AppException(ErrorCode.REGISTRATION_PROVISIONING_FAILED);
    }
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
      throw this.invalidCredentials();
    }
    await this.users.updateOne(
      { id: user.id },
      { $set: { lastLoginAt: new Date() } },
    );
    await this.audit(user.id, 'FIREBASE_LOGIN', 'P2P_USER', user.id, 'SUCCESS');
    return this.issueTokenPair(user);
  }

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
      await this.audit(
        user.id,
        'PASSWORD_RESET_OTP_DELIVERY_FAILED',
        'P2P_USER',
        user.id,
        'FAILED',
      );
      return response;
    }

    await this.audit(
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
        { new: true },
      )
      .select('+otpHash')
      .exec();
    if (!attempted || !(await this.passwordHasher.compare(input.otpCode, attempted.otpHash))) {
      if (attempted) {
        await this.audit(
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

    if (this.usesDevelopmentIdentity()) {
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

    await this.audit(
      user.id,
      'PASSWORD_RESET_COMPLETED',
      'P2P_USER',
      user.id,
      'SUCCESS',
      input.resetRequestId,
    );
    return { success: true };
  }

  async securityStatus(userId: string) {
    const [user, smartOtp] = await Promise.all([
      this.users.findOne({ id: userId }).select('+transactionPinHash').exec(),
      this.smartOtpCredentials.findOne({ userId }).select('status').exec(),
    ]);
    if (!user) throw this.invalidCredentials();
    const smartOtpStatus = smartOtp?.status ?? 'NOT_CONFIGURED';
    return {
      transactionPinConfigured: Boolean(user.transactionPinHash),
      smartOtpConfigured: smartOtpStatus === 'ACTIVE',
      smartOtpStatus,
    };
  }

  async activateSmartOtp(userId: string) {
    const existing = await this.smartOtpCredentials
      .findOne({ userId })
      .select('activationId status')
      .exec();
    if (existing?.status === 'ACTIVE') {
      throw new AppException(ErrorCode.SMART_OTP_ALREADY_ACTIVE, {
        message:
          'Smart OTP is already active. Disable it before setting up a new credential.',
      });
    }

    const secret = generateTotpSecret();
    const activationId = randomUUID();
    const encryptedSecret = encryptAes256Gcm(
      secret,
      this.smartOtpEncryptionKey(),
    );

    if (existing) {
      const updated = await this.smartOtpCredentials
        .findOneAndUpdate(
          {
            activationId: existing.activationId,
            userId,
            status: { $ne: 'ACTIVE' },
          },
          {
            $set: {
              activationId,
              activatedAt: null,
              algorithm: 'SHA1',
              digits: 6,
              failedAttempts: 0,
              lastUsedTimeStep: null,
              lastVerifiedAt: null,
              lockedUntil: null,
              period: 30,
              secretEncrypted: encryptedSecret,
              status: 'PENDING',
            },
          },
          { new: true },
        )
        .exec();
      if (!updated) {
        throw new AppException(ErrorCode.SMART_OTP_ALREADY_ACTIVE);
      }
    } else {
      try {
        await this.smartOtpCredentials.create({
          activationId,
          algorithm: 'SHA1',
          digits: 6,
          period: 30,
          secretEncrypted: encryptedSecret,
          status: 'PENDING',
          userId,
        });
      } catch (error) {
        if (this.isDuplicateKeyError(error)) {
          throw new AppException(ErrorCode.SMART_OTP_ACTIVATION_IN_PROGRESS);
        }
        throw error;
      }
    }

    await this.audit(
      userId,
      'SMART_OTP_ACTIVATION_STARTED',
      'SMART_OTP_CREDENTIAL',
      userId,
      'SUCCESS',
    );
    return { activationId, algorithm: 'SHA1', digits: 6, period: 30, secret };
  }

  async confirmSmartOtpActivation(userId: string, input: ConfirmSmartOtpDto) {
    const credential = await this.smartOtpCredentials
      .findOne({ activationId: input.activationId, status: 'PENDING', userId })
      .select('+secretEncrypted')
      .exec();
    if (!credential) {
      throw new AppException(ErrorCode.SMART_OTP_ACTIVATION_INVALID);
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
        'SMART_OTP_ACTIVATION_FAILED',
      );
      throw new AppException(ErrorCode.SMART_OTP_INVALID);
    }

    const activated = await this.smartOtpCredentials
      .findOneAndUpdate(
        { activationId: input.activationId, status: 'PENDING', userId },
        {
          $set: {
            activatedAt: new Date(),
            activationId: null,
            failedAttempts: 0,
            lastUsedTimeStep: matchedStep,
            lastVerifiedAt: new Date(),
            lockedUntil: null,
            status: 'ACTIVE',
          },
        },
        { new: true },
      )
      .exec();
    if (!activated) {
      throw new AppException(ErrorCode.SMART_OTP_ACTIVATION_INVALID);
    }
    await this.users.updateOne(
      { id: userId },
      { $inc: { securityVersion: 1 } },
    );

    await this.audit(
      userId,
      'SMART_OTP_ACTIVATED',
      'SMART_OTP_CREDENTIAL',
      userId,
      'SUCCESS',
    );
    return { success: true };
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
        { new: true },
      )
      .exec();
    if (!accepted) {
      await this.audit(
        userId,
        'SMART_OTP_REPLAY_REJECTED',
        'SMART_OTP_CREDENTIAL',
        userId,
        'FAILED',
      );
      throw new AppException(ErrorCode.SMART_OTP_REPLAYED);
    }

    await this.audit(
      userId,
      'SMART_OTP_VERIFIED',
      'SMART_OTP_CREDENTIAL',
      userId,
      'SUCCESS',
    );
    return { valid: true };
  }

  async disableSmartOtp(userId: string, input: DisableSmartOtpDto) {
    await this.verifyTransactionPin(userId, input.transactionPin);
    await this.verifySmartOtp(userId, { otp: input.otp });
    const disabled = await this.smartOtpCredentials
      .findOneAndDelete({ status: 'ACTIVE', userId })
      .exec();
    if (!disabled) {
      throw new AppException(ErrorCode.SMART_OTP_NOT_ACTIVE);
    }
    await Promise.all([
      this.refreshTokens.updateMany(
        { revokedAt: null, userId },
        { $set: { revokedAt: new Date() } },
      ),
      this.userDevices.updateMany(
        { revokedAt: null, userId },
        { $set: { biometricEnabled: false, revokedAt: new Date() } },
      ),
      this.users.updateOne({ id: userId }, { $inc: { securityVersion: 1 } }),
    ]);
    await this.audit(
      userId,
      'SMART_OTP_DISABLED',
      'SMART_OTP_CREDENTIAL',
      userId,
      'SUCCESS',
    );
    return { success: true };
  }

  private smartOtpEncryptionKey(): string {
    const key = this.config.get<string>('auth.smartOtpEncryptionKey');
    if (!key) {
      throw new AppException(ErrorCode.SMART_OTP_UNAVAILABLE);
    }
    return key;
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
        { new: true },
      )
      .exec();
    if (!failedCredential) {
      throw new AppException(ErrorCode.SMART_OTP_LOCKED);
    }
    await this.audit(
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

  private isDuplicateKeyError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    );
  }

  async changePassword(userId: string, input: ChangePasswordDto) {
    if (input.newPassword !== input.confirmPassword) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Mật khẩu xác nhận không khớp',
      });
    }
    const user = await this.requireCurrentPassword(
      userId,
      input.currentPassword,
    );
    if (this.usesDevelopmentIdentity()) {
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
    await this.audit(userId, 'PASSWORD_CHANGED', 'P2P_USER', userId, 'SUCCESS');
    return { success: true };
  }

  async setTransactionPin(userId: string, input: SetTransactionPinDto) {
    if (input.pin !== input.confirmPin) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Mã PIN xác nhận không khớp',
      });
    }
    await this.requireCurrentPassword(userId, input.currentPassword);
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
    await this.audit(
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

    const valid = await this.passwordHasher.compare(pin, user.transactionPinHash);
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
        transactionPinFailedAttempts: { $lt: TRANSACTION_PIN_MAX_FAILED_ATTEMPTS },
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
      { new: true },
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

    await this.audit(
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
      throw this.invalidCredentials();
    }

    if (
      !device.biometricTokenHash ||
      !(await this.passwordHasher.compare(
        input.credential,
        device.biometricTokenHash,
      ))
    ) {
      await this.audit(
        null,
        'BIOMETRIC_LOGIN_FAILED',
        'DEVICE',
        input.deviceId,
        'FAILED',
      );
      throw this.invalidCredentials();
    }

    const user = await this.users.findOne({ id: device.userId }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw this.invalidCredentials();
    }

    await this.userDevices.updateOne(
      { _id: device._id },
      { $set: { lastUsedAt: new Date() } },
    );
    await this.users.updateOne(
      { id: user.id },
      { $set: { lastLoginAt: new Date() } },
    );
    await this.audit(
      user.id,
      'BIOMETRIC_LOGIN',
      'P2P_USER',
      user.id,
      'SUCCESS',
    );

    if (this.usesDevelopmentIdentity()) {
      return this.issueTokenPair(user);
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
    return this.keycloakTokenResponse(user, keycloakTokens);
  }

  async revokeBiometric(
    userId: string,
    input: import('@modules/auth/dto/biometric.dto').BiometricRevokeDto,
  ) {
    await this.userDevices.updateOne(
      { deviceId: input.deviceId, userId },
      { $set: { biometricEnabled: false, revokedAt: new Date() } },
    );
    await this.audit(
      userId,
      'BIOMETRIC_REVOKED',
      'P2P_USER',
      userId,
      'SUCCESS',
    );
    return { success: true };
  }

  async login(input: LoginDto) {
    const phoneNumber = normalizeVietnamesePhoneNumber(input.phoneNumber);
    const user = await this.users.findOne({ phoneNumber }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw this.invalidCredentials();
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
      await this.audit(user.id, 'LOGIN', 'P2P_USER', user.id, 'FAILED');
      throw this.invalidCredentials();
    }
    await this.users.updateOne(
      { id: user.id },
      { $set: { lastLoginAt: new Date() } },
    );
    await this.audit(user.id, 'LOGIN', 'P2P_USER', user.id, 'SUCCESS');
    return usesDevelopmentIdentity
      ? this.issueTokenPair(user)
      : this.keycloakTokenResponse(user, keycloakTokens as IdentityTokenSet);
  }

  async validateAccessToken(token: string): Promise<{
    actorType: 'APP_USER' | 'STAFF';
    email?: string;
    permissions?: string[];
    phoneNumber?: string;
    role?: string;
    roles?: string[];
    status?: string;
    sub: string;
  }> {
    let payload: {
      actorType?: 'APP_USER' | 'CUSTOMER' | 'STAFF';
      email?: string;
      permissions?: string[];
      phoneNumber?: string;
      role?: string;
      roles?: string[];
      securityVersion?: number;
      status?: string;
      sub?: string;
      tokenType?: string;
    };
    try {
      payload = await this.jwtService.verifyAsync<{
        actorType?: 'APP_USER' | 'CUSTOMER' | 'STAFF';
        email?: string;
        permissions?: string[];
        phoneNumber?: string;
        role?: string;
        roles?: string[];
        securityVersion?: number;
        status?: string;
        sub?: string;
        tokenType?: string;
      }>(token);
    } catch {
      // A Keycloak customer token is not signed with the local JWT secret.
      // In non-development environments, allow its dedicated verifier to run.
      if (this.usesDevelopmentIdentity()) {
        throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
      }
      try {
        const claims = await this.keycloakAccessTokens.verifyAccessToken(token);
        return this.tokenPayloadForKeycloakSubject(claims.sub);
      } catch {
        throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
      }
    }

    if (!payload.sub) {
      throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    }
    if (payload.tokenType === 'staff_access') {
      if (payload.actorType !== 'STAFF') {
        throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
      }
      const staff = this.staffUsers
        ? await this.staffUsers.findOne({ id: payload.sub }).exec()
        : null;
      if (!staff || staff.status !== 'ACTIVE') {
        throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
      }
      return {
        actorType: 'STAFF',
        email: staff.email,
        permissions: staffPermissions(staff.role),
        role: staff.role,
        roles: [staff.role],
        status: staff.status,
        sub: staff.id,
      };
    }
    if (
      payload.tokenType !== 'p2p_access' ||
      (payload.actorType !== 'APP_USER' && payload.actorType !== 'CUSTOMER')
    ) {
      throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    }
    const user = await this.users.findOne({ id: payload.sub }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    }
    if (payload.securityVersion !== (user.securityVersion ?? 0)) {
      throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    }
    const normalizedUser = await this.normalizeCustomerIdentity(user);
    return {
      actorType: 'APP_USER',
      email: normalizedUser.email ?? undefined,
      permissions: this.permissionService.getGrantedPermissions(
        normalizedUser.ekycStatus,
        normalizedUser.roles,
      ),
      phoneNumber: normalizedUser.phoneNumber,
      role: this.canonicalRole(normalizedUser.primaryRole),
      roles: normalizedUser.roles,
      status: normalizedUser.status,
      sub: normalizedUser.id,
    };
  }

  async refresh(refreshToken: string) {
    if (!this.usesDevelopmentIdentity()) {
      const tokens = await this.identityProvider.refreshUserToken(refreshToken);
      if (!tokens) throw this.invalidCredentials();
      const user = await this.users
        .findOne({ keycloakUserId: tokens.subject })
        .exec();
      if (!user || !user.enabled || user.status !== 'ACTIVE') {
        throw this.invalidCredentials();
      }
      return this.keycloakTokenResponse(user, tokens);
    }
    const payload = await this.verifyRefreshToken(refreshToken);
    const user = await this.users.findOne({ id: payload.sub }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw this.invalidCredentials();
    }
    const tokens = await this.refreshTokens
      .find({
        expiresAt: { $gt: new Date() },
        revokedAt: null,
        userId: user.id,
      })
      .select('+tokenHash')
      .exec();
    const token = await this.findRefreshToken(tokens, refreshToken);
    if (!token) throw this.invalidCredentials();
    await this.refreshTokens.updateOne(
      { id: token.id },
      { $set: { revokedAt: new Date() } },
    );
    return this.issueTokenPair(user);
  }

  async logout(
    refreshToken?: string,
  ): Promise<{ message: string; success: boolean }> {
    if (!this.usesDevelopmentIdentity()) {
      if (refreshToken) {
        try {
          await this.identityProvider.logout(refreshToken);
        } catch {
          // Logout remains idempotent and never exposes provider token state.
        }
      }
      return { message: 'ÄÄƒng xuáº¥t thÃ nh cÃ´ng', success: true };
    }
    if (refreshToken) {
      try {
        const payload = await this.verifyRefreshToken(refreshToken);
        const tokens = await this.refreshTokens
          .find({ revokedAt: null, userId: payload.sub })
          .select('+tokenHash')
          .exec();
        const token = await this.findRefreshToken(tokens, refreshToken);
        if (token) {
          await this.refreshTokens.updateOne(
            { id: token.id },
            { $set: { revokedAt: new Date() } },
          );
        }
      } catch {
        // Idempotent logout intentionally does not reveal token state.
      }
    }
    return { message: 'Đăng xuất thành công', success: true };
  }

  async logoutAll(userId: string): Promise<{ success: boolean }> {
    if (!this.usesDevelopmentIdentity()) {
      const user = await this.users.findOne({ id: userId }).exec();
      if (user?.keycloakUserId) {
        await this.identityProvider.logoutAllSessions(user.keycloakUserId);
      }
      await this.users.updateOne(
        { id: userId },
        { $inc: { securityVersion: 1 } },
      );
      await this.audit(userId, 'LOGOUT_ALL', 'P2P_USER', userId, 'SUCCESS');
      return { success: true };
    }
    await this.refreshTokens.updateMany(
      { revokedAt: null, userId },
      { $set: { revokedAt: new Date() } },
    );
    await this.userDevices.updateMany(
      { revokedAt: null, userId },
      { $set: { biometricEnabled: false, revokedAt: new Date() } },
    );
    await this.users.updateOne(
      { id: userId },
      { $inc: { securityVersion: 1 } },
    );
    await this.audit(userId, 'LOGOUT_ALL', 'P2P_USER', userId, 'SUCCESS');
    return { success: true };
  }

  async me(userId: string) {
    const user = await this.users.findOne({ id: userId }).exec();
    if (!user) {
      throw new AppException(ErrorCode.INVALID_TOKEN);
    }
    return this.safeUser(user);
  }

  async tokenPayloadForKeycloakSubject(keycloakUserId: string) {
    const user = await this.users.findOne({ keycloakUserId }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw this.invalidCredentials();
    }
    const normalizedUser = await this.normalizeCustomerIdentity(user);
    const roles = normalizedUser.roles;
    return {
      actorType: 'APP_USER' as const,
      permissions: this.permissionService.getGrantedPermissions(
        normalizedUser.ekycStatus,
        roles,
      ),
      phoneNumber: normalizedUser.phoneNumber,
      role: normalizedUser.primaryRole,
      roles,
      status: normalizedUser.status,
      sub: normalizedUser.id,
      tokenType: 'access' as const,
    };
  }

  private validateRegistration(input: RegisterDto): void {
    if (input.password !== input.confirmPassword) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Mật khẩu xác nhận không khớp',
      });
    }
    if (!input.acceptedTerms || !input.acceptedPrivacyPolicy) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Bạn phải đồng ý điều khoản và chính sách bảo mật',
      });
    }
    if (input.dateOfBirth && this.calculateAge(input.dateOfBirth) < 18) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Người dùng phải đủ 18 tuổi',
      });
    }
  }

  private async issueTokenPair(user: UserDocument) {
    user = await this.normalizeCustomerIdentity(user);
    const roles = user.roles;
    const primaryRole = user.primaryRole;
    const accessToken = await this.jwtService.signAsync(
      {
        actorType: 'APP_USER',
        ekycStatus: user.ekycStatus,
        permissions: this.permissionService.getGrantedPermissions(
          user.ekycStatus,
          roles,
        ),
        phoneNumber: user.phoneNumber,
        role: primaryRole,
        roles,
        securityVersion: user.securityVersion ?? 0,
        status: user.status,
        sub: user.id,
        tokenType: 'p2p_access',
      },
      { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
    );
    const refreshToken = await this.jwtService.signAsync(
      { actorType: 'APP_USER', sub: user.id, tokenType: 'p2p_refresh' },
      { expiresIn: REFRESH_TOKEN_TTL_SECONDS, jwtid: randomUUID() },
    );
    await this.refreshTokens.create({
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      tokenHash: await this.passwordHasher.hash(refreshToken),
      userId: user.id,
    });
    return {
      accessToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      nextAction: this.permissionService.getNextAction(user.ekycStatus),
      refreshExpiresIn: REFRESH_TOKEN_TTL_SECONDS,
      refreshToken,
      tokenType: 'Bearer',
      user: await this.safeUser(user),
    };
  }

  private async keycloakTokenResponse(
    user: UserDocument,
    tokens: IdentityTokenSet,
  ) {
    return {
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      nextAction: this.permissionService.getNextAction(user.ekycStatus),
      refreshExpiresIn: tokens.refreshExpiresIn,
      refreshToken: tokens.refreshToken,
      tokenType: tokens.tokenType,
      user: await this.safeUser(user),
    };
  }

  private async safeUser(
    user: UserDocument,
    fineractProvisioned?: boolean,
    fineractSavingsProvisioned?: boolean,
  ) {
    user = await this.normalizeCustomerIdentity(user);
    const isFineractProvisioned =
      fineractProvisioned ??
      Boolean(await this.fineractClients.exists({ userId: user.id }));
    const isSavingsProvisioned =
      fineractSavingsProvisioned ??
      Boolean(await this.savingsAccounts.exists({ userId: user.id }));

    return {
      createdAt: user.createdAt,
      ekycStatus: user.ekycStatus,
      fineractProvisioned: isFineractProvisioned,
      fineractSavingsProvisioned: isSavingsProvisioned,
      fullName: user.fullName,
      id: user.id,
      keycloakProvisioned: Boolean(user.keycloakUserId),
      nextAction: this.permissionService.getNextAction(user.ekycStatus),
      phoneNumber: user.phoneNumber,
      permissions: this.permissionService.getPermissions(
        user.ekycStatus,
        user.roles,
      ),
      role: this.canonicalRole(user.primaryRole),
      roles: user.roles,
      status: user.status,
    };
  }

  private async registrationResponse(user: UserDocument) {
    return {
      ...(await this.safeUser(user, true, true)),
      createdAt: user.createdAt,
    };
  }

  private async verifyRefreshToken(
    token: string,
  ): Promise<{ sub: string; tokenType: string }> {
    try {
      const payload = await this.jwtService.verifyAsync<{
        actorType?: 'APP_USER';
        sub: string;
        tokenType: string;
      }>(token);
      // Existing customer refresh tokens did not have a discriminator. Keep
      // them valid until expiry; all newly issued tokens use APP_USER.
      if (
        payload.tokenType !== 'p2p_refresh' ||
        (payload.actorType !== undefined && payload.actorType !== 'APP_USER')
      ) {
        throw new AppException(ErrorCode.AUTH_REFRESH_TOKEN_INVALID);
      }
      return payload;
    } catch {
      throw this.invalidCredentials();
    }
  }

  private async findRefreshToken(
    tokens: Array<{ id: string; tokenHash: string }>,
    rawToken: string,
  ) {
    for (const token of tokens) {
      if (await this.passwordHasher.compare(rawToken, token.tokenHash)) {
        return token;
      }
    }
    return null;
  }

  private invalidCredentials(): AppException {
    return new AppException(ErrorCode.INVALID_CREDENTIALS);
  }

  private usesDevelopmentIdentity(): boolean {
    return (
      this.config.get<string>('integrations.identityProvider') === 'development'
    );
  }

  private async requireCurrentPassword(
    userId: string,
    password: string,
  ): Promise<User> {
    const user = await this.users.findOne({ id: userId }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE')
      throw this.invalidCredentials();

    if (this.usesDevelopmentIdentity()) {
      const credential = await this.developmentCredentials
        .findOne({ userId })
        .select('+passwordHash')
        .exec();
      if (
        !credential ||
        !(await this.passwordHasher.compare(password, credential.passwordHash))
      )
        throw this.invalidCredentials();
      return user;
    }

    const tokens = await this.identityProvider.authenticateUser({
      password,
      phoneNumber: user.phoneNumber,
    });
    if (
      !tokens ||
      !user.keycloakUserId ||
      tokens.subject !== user.keycloakUserId
    )
      throw this.invalidCredentials();
    return user;
  }

  private calculateAge(dateOfBirth: Date): number {
    const today = new Date();
    let age = today.getUTCFullYear() - dateOfBirth.getUTCFullYear();
    const monthDifference = today.getUTCMonth() - dateOfBirth.getUTCMonth();
    if (
      monthDifference < 0 ||
      (monthDifference === 0 && today.getUTCDate() < dateOfBirth.getUTCDate())
    ) {
      age -= 1;
    }
    return age;
  }

  private isFineractClientActive(client: { status?: string | null }): boolean {
    return client.status?.toUpperCase() === 'ACTIVE';
  }

  private canonicalRole(role: CustomerRoleCode | 'LENDER'): CustomerRoleCode {
    return role === 'LENDER' ? RegistrationRole.INVESTOR : role;
  }

  private async normalizeCustomerIdentity(
    user: UserDocument,
  ): Promise<UserDocument> {
    const rawPrimaryRole = user.primaryRole as unknown as string;
    const rawRoles = user.roles as unknown as string[];
    const allowedRoles = new Set(['BORROWER', 'INVESTOR', 'LENDER']);
    if (
      !allowedRoles.has(rawPrimaryRole) ||
      rawRoles.some((role) => !allowedRoles.has(role))
    ) {
      throw this.invalidCredentials();
    }

    const primaryRole = this.canonicalRole(
      rawPrimaryRole as CustomerRoleCode | 'LENDER',
    );
    const roles = Array.from(
      new Set(
        rawRoles.map((role) =>
          this.canonicalRole(role as CustomerRoleCode | 'LENDER'),
        ),
      ),
    );
    if (!roles.includes(primaryRole)) roles.unshift(primaryRole);

    const needsUpdate =
      primaryRole !== rawPrimaryRole ||
      roles.length !== rawRoles.length ||
      roles.some((role, index) => role !== rawRoles[index]);
    if (!needsUpdate) return user;

    await this.users.updateOne(
      { id: user.id },
      { $set: { primaryRole, roles } },
    );
    user.primaryRole = primaryRole;
    user.roles = roles;
    return user;
  }

  private resolveRegistrationRoles(input: RegisterDto): {
    primaryRole: RegistrationRole;
    roles: CustomerRoleCode[];
  } {
    if (input.role && input.roles?.length) {
      throw new AppException(ErrorCode.INVALID_REGISTRATION_ROLE, {
        message: 'Send either role or legacy roles, not both',
      });
    }
    if (input.role) return { primaryRole: input.role, roles: [input.role] };
    const legacyRoles = input.roles ?? [];
    if (legacyRoles.length !== 1) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Registration role is required',
      });
    }
    const legacyRole = legacyRoles[0];
    if (!['BORROWER', 'INVESTOR', 'LENDER'].includes(legacyRole)) {
      throw new AppException(ErrorCode.INVALID_REGISTRATION_ROLE);
    }
    const primaryRole = this.canonicalRole(legacyRole) as RegistrationRole;
    return {
      primaryRole,
      roles: [primaryRole],
    };
  }

  private async ensureRoleProfiles(
    session: ClientSession,
    userId: string,
    roles: CustomerRoleCode[],
  ): Promise<void> {
    if (roles.includes('BORROWER')) {
      await this.borrowerProfiles.updateOne(
        { userId },
        { $setOnInsert: { id: randomUUID(), userId, creditScore: 500 } },
        { session, upsert: true },
      );
    }
    if (roles.includes('INVESTOR')) {
      await this.investorProfiles.updateOne(
        { userId },
        { $setOnInsert: { id: randomUUID(), userId } },
        { session, upsert: true },
      );
    }
  }

  private async audit(
    actorUserId: string | null,
    action: string,
    targetType: string,
    targetId: string,
    result: string,
    correlationId?: string,
  ): Promise<void> {
    await this.auditLogs.create({
      action,
      actorUserId,
      correlationId: correlationId ?? null,
      result,
      targetId,
      targetType,
    });
  }
}
