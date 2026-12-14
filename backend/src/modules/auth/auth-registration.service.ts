import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import { normalizeVietnamesePhoneNumber } from '@common/utils/phone-number.util';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import type {
  FineractClientApi,
  IdentityProviderClient,
} from '@integrations/integration.types';
import {
  FINERACT_CLIENT,
  IDENTITY_PROVIDER,
} from '@integrations/integration.types';
import { BankingService } from '@modules/banking/banking.service';
import { User, UserDocument } from '@modules/users/schemas/user.schema';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { FineractClientMapping } from '../fineract/schemas/fineract-client.schema';
import { AuthIdentityService } from './auth-identity.service';
import { RegisterDto } from './dto/register.dto';
import { assertValidTestRegistrationOtp } from './registration-otp.policy';
import { P2pDevelopmentCredential } from './schemas/p2p-development-credential.schema';
import { RegistrationJob } from './schemas/registration-job.schema';
@Injectable()
export class AuthRegistrationService {
  constructor(
    private readonly config: ConfigService,
    private readonly identity: AuthIdentityService,
    @InjectModel(User.name)
    private readonly users: Model<User>,
    @InjectModel(RegistrationJob.name)
    private readonly registrationJobs: Model<RegistrationJob>,
    private readonly transactions: TransactionManagerService,
    @Inject(IDENTITY_PROVIDER)
    private readonly identityProvider: IdentityProviderClient,
    @InjectModel(FineractClientMapping.name)
    private readonly fineractClients: Model<FineractClientMapping>,
    @Inject(FINERACT_CLIENT) private readonly fineractClient: FineractClientApi,
    @Inject(BankingService)
    @Optional()
    private readonly bankingService: BankingService | undefined,
    @InjectModel(P2pDevelopmentCredential.name)
    private readonly developmentCredentials: Model<P2pDevelopmentCredential>,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
  ) {}

  async register(input: RegisterDto) {
    assertValidTestRegistrationOtp({
      enabled: this.config.get<boolean>('auth.registrationTestOtpEnabled'),
      expectedOtp: this.config.get<string>('auth.registrationTestOtpValue'),
      providedOtp: input.otpCode,
    });
    this.validateRegistration(input);

    const phoneNumber = normalizeVietnamesePhoneNumber(input.phoneNumber);
    const registration = this.identity.resolveRegistrationRoles(input);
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
        await this.identity.ensureRoleProfiles(
          session,
          current.id,
          registration.roles,
        );
        return current;
      });
    } catch (error) {
      if (this.identity.isDuplicateKeyError(error)) {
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

      await this.identity.audit(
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
      await this.identity.audit(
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

  private async registrationResponse(user: UserDocument) {
    return {
      ...(await this.identity.safeUser(user, true, true)),
      createdAt: user.createdAt,
    };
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
}
