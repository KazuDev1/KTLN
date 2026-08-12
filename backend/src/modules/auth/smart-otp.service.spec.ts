import { ConfigService } from '@nestjs/config';
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access */
// These unit tests inspect writes made to partial Mongoose model mocks.
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import { AppException } from '@common/exceptions/app.exception';
import { randomBytes } from 'crypto';
import { Model } from 'mongoose';
import { encryptAes256Gcm } from '@common/utils/aes-256-gcm';
import { generateTotp } from '@common/utils/totp';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { InvestorProfile } from '../investor/schemas/investor-profile.schema';
import { P2pDevelopmentCredential } from './schemas/p2p-development-credential.schema';
import { RefreshToken } from './schemas/refresh-token.schema';
import { User } from '../users/schemas/user.schema';
import { RegistrationJob } from './schemas/registration-job.schema';
import { UserDevice } from './schemas/user-device.schema';
import { PermissionDefinition } from './schemas/permission-definition.schema';
import { RoleDefinition } from './schemas/role-definition.schema';
import { SmartOtpCredential } from './schemas/smart-otp-credential.schema';
import { AuditLog } from '@infra/database/schemas/database.schemas';
import { FineractClientMapping } from '../fineract/schemas/fineract-client.schema';
import { SavingsAccount } from '../fineract/schemas/savings-account.schema';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import type {
  FineractClientApi,
  IdentityProviderClient,
} from '@integrations/integration.types';
import { FirebaseAuthService } from '@modules/firebase/firebase-auth.service';
import { KeycloakAccessTokenService } from '@integrations/keycloak-access-token.service';
import { PermissionService } from './permission.service';
import { AuthService } from './auth.service';

function model<T>(): Model<T> {
  return {} as Model<T>;
}

function query<T>(value: T) {
  return {
    exec: jest.fn().mockResolvedValue(value),
    select: jest.fn().mockReturnThis(),
  };
}

function buildService(smartOtpCredentials: Partial<Model<SmartOtpCredential>>) {
  const key = randomBytes(32).toString('base64');
  const config = {
    get: jest.fn((name: string) =>
      name === 'auth.smartOtpEncryptionKey' ? key : undefined,
    ),
  } as unknown as ConfigService;
  const auditLogs = {
    create: jest.fn().mockResolvedValue(undefined),
  } as unknown as Model<AuditLog>;
  const passwordHasher: PasswordHasher = {
    compare: jest.fn(),
    hash: jest.fn(),
  };
  const service = new AuthService(
    config,
    new JwtService({ secret: 'test-secret' }),
    {} as TransactionManagerService,
    model<User>(),
    model<BorrowerProfile>(),
    model<InvestorProfile>(),
    model<RegistrationJob>(),
    model<P2pDevelopmentCredential>(),
    model<RefreshToken>(),
    auditLogs,
    model<UserDevice>(),
    model<FineractClientMapping>(),
    model<SavingsAccount>(),
    smartOtpCredentials as Model<SmartOtpCredential>,
    passwordHasher,
    {} as IdentityProviderClient,
    {} as FineractClientApi,
    new PermissionService(),
    {} as FirebaseAuthService,
    {} as KeycloakAccessTokenService,
  );
  return { key, service, smartOtpCredentials };
}

describe('AuthService Smart OTP', () => {
  it('does not rotate an active credential through activation', async () => {
    const smartOtpCredentials = {
      findOne: jest.fn().mockReturnValue(query({ status: 'ACTIVE' })),
    };
    const { service } = buildService(smartOtpCredentials);

    await expect(service.activateSmartOtp('user-1')).rejects.toMatchObject({
      status: 409,
    });
  });

  it('creates a pending credential with encrypted secret and an activation binding', async () => {
    const smartOtpCredentials = {
      create: jest.fn().mockResolvedValue(undefined),
      findOne: jest.fn().mockReturnValue(query(null)),
    };
    const { service, key } = buildService(smartOtpCredentials);

    const result = await service.activateSmartOtp('user-1');
    const created = smartOtpCredentials.create.mock.calls[0][0];

    expect(result.activationId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(created.status).toBe('PENDING');
    expect(created.secretEncrypted).not.toContain(result.secret);
    expect(created.secretEncrypted.split(':')).toHaveLength(3);
    expect(() => encryptAes256Gcm(result.secret, key)).not.toThrow();
  });

  it('activates only after a valid OTP and consumes that time step', async () => {
    const key = randomBytes(32).toString('base64');
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const credential = {
      activationId: 'b4e37a93-9ec5-40e3-9f51-c21fb38a0269',
      algorithm: 'SHA1',
      digits: 6,
      failedAttempts: 0,
      id: 'credential-1',
      lockedUntil: null,
      period: 30,
      secretEncrypted: encryptAes256Gcm(secret, key),
      status: 'PENDING',
      userId: 'user-1',
    } as SmartOtpCredential;
    const smartOtpCredentials = {
      findOne: jest.fn().mockReturnValue(query(credential)),
      findOneAndUpdate: jest
        .fn()
        .mockReturnValue(query({ ...credential, status: 'ACTIVE' })),
    };
    const { service } = buildService(smartOtpCredentials);
    jest.spyOn((service as any).config, 'get').mockReturnValue(key);

    await expect(
      service.confirmSmartOtpActivation('user-1', {
        activationId: credential.activationId!,
        otp: generateTotp(secret),
      }),
    ).resolves.toEqual({ success: true });
    expect(
      smartOtpCredentials.findOneAndUpdate.mock.calls[0][1].$set
        .lastUsedTimeStep,
    ).toEqual(expect.any(Number));
  });

  it('rejects replayed active OTPs even when the TOTP itself is valid', async () => {
    const key = randomBytes(32).toString('base64');
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const credential = {
      algorithm: 'SHA1',
      digits: 6,
      failedAttempts: 0,
      id: 'credential-1',
      lockedUntil: null,
      period: 30,
      secretEncrypted: encryptAes256Gcm(secret, key),
      status: 'ACTIVE',
      userId: 'user-1',
    } as SmartOtpCredential;
    const smartOtpCredentials = {
      findOne: jest.fn().mockReturnValue(query(credential)),
      findOneAndUpdate: jest.fn().mockReturnValue(query(null)),
    };
    const { service } = buildService(smartOtpCredentials);
    jest.spyOn((service as any).config, 'get').mockReturnValue(key);

    await expect(
      service.verifySmartOtp('user-1', { otp: generateTotp(secret) }),
    ).rejects.toBeInstanceOf(AppException);
    expect(
      smartOtpCredentials.findOneAndUpdate.mock.calls[0][0].$or,
    ).toBeDefined();
  });

  it('records an invalid OTP attempt without activating or accepting the credential', async () => {
    const key = randomBytes(32).toString('base64');
    const credential = {
      algorithm: 'SHA1',
      digits: 6,
      failedAttempts: 0,
      id: 'credential-1',
      lockedUntil: null,
      period: 30,
      secretEncrypted: encryptAes256Gcm(
        'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
        key,
      ),
      status: 'ACTIVE',
      userId: 'user-1',
    } as SmartOtpCredential;
    const smartOtpCredentials = {
      findOne: jest.fn().mockReturnValue(query(credential)),
      updateOne: jest.fn().mockReturnValue(query({ modifiedCount: 1 })),
    };
    const { service } = buildService(smartOtpCredentials);
    jest.spyOn((service as any).config, 'get').mockReturnValue(key);

    await expect(
      service.verifySmartOtp('user-1', { otp: '000000' }),
    ).rejects.toBeInstanceOf(AppException);
    expect(smartOtpCredentials.updateOne).toHaveBeenCalledWith(
      { id: 'credential-1', status: 'ACTIVE' },
      { $set: { failedAttempts: 1, lockedUntil: null } },
    );
  });

  it('blocks verification while the credential is locked', async () => {
    const smartOtpCredentials = {
      findOne: jest.fn().mockReturnValue(
        query({
          lockedUntil: new Date(Date.now() + 60_000),
          status: 'ACTIVE',
        }),
      ),
    };
    const { service } = buildService(smartOtpCredentials);

    await expect(
      service.verifySmartOtp('user-1', { otp: '000000' }),
    ).rejects.toMatchObject({
      status: 429,
    });
  });
});
