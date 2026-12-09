import { ConfigService } from '@nestjs/config';
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access */
import { JwtService } from '@nestjs/jwt';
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
  const users = {
    findOne: jest.fn().mockReturnValue(
      query({
        id: 'user-1',
        transactionPinFailedAttempts: 0,
        transactionPinHash: 'hashed-pin',
        transactionPinLockedUntil: null,
      }),
    ),
    updateOne: jest.fn().mockReturnValue(query({ modifiedCount: 1 })),
  } as unknown as Model<User>;
  const passwordHasher: PasswordHasher = {
    compare: jest.fn(),
    hash: jest.fn(),
  };
  const service = new AuthService(
    config,
    new JwtService({ secret: 'test-secret' }),
    {} as TransactionManagerService,
    users,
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
  const verifyPassword = jest
    .spyOn(service as unknown as { requireCurrentPassword: (userId: string, password: string) => Promise<User> }, 'requireCurrentPassword')
    .mockResolvedValue({ id: 'user-1' } as User);
  return { key, service, smartOtpCredentials, verifyPassword };
}

describe('AuthService Smart OTP', () => {
  it('rejects activation before reading the stored secret when password verification fails', async () => {
    const credentials = { findOne: jest.fn() };
    const { service, verifyPassword } = buildService(credentials);
    verifyPassword.mockRejectedValueOnce(new Error('Invalid credentials'));

    await expect(service.activateSmartOtp('user-1', 'wrong-password')).rejects.toThrow('Invalid credentials');
    expect(verifyPassword).toHaveBeenCalledWith('user-1', 'wrong-password');
    expect(credentials.findOne).not.toHaveBeenCalled();
  });

  it('returns the same active credential on repeated activation', async () => {
    const key = randomBytes(32).toString('base64');
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const credential = {
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secretEncrypted: encryptAes256Gcm(secret, key),
      status: 'ACTIVE',
      userId: 'user-1',
    } as SmartOtpCredential;
    const smartOtpCredentials = {
      findOne: jest.fn().mockReturnValue(query(credential)),
      create: jest.fn(),
    };
    const { service } = buildService(smartOtpCredentials);
    jest.spyOn((service as any).config, 'get').mockReturnValue(key);

    await expect(service.activateSmartOtp('user-1', 'current-password')).resolves.toEqual({
      status: 'ACTIVE',
      secret,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
    });
    expect(smartOtpCredentials.create).not.toHaveBeenCalled();
  });

  it('creates one active credential with an encrypted secret', async () => {
    const smartOtpCredentials = {
      create: jest.fn().mockResolvedValue(undefined),
      findOne: jest.fn().mockReturnValue(query(null)),
    };
    const { service, key } = buildService(smartOtpCredentials);

    const result = await service.activateSmartOtp('user-1', 'current-password');
    const created = smartOtpCredentials.create.mock.calls[0][0];

    expect(result.status).toBe('ACTIVE');
    expect(result.secret).toMatch(/^[A-Z2-7]+=*$/);
    expect(created.status).toBe('ACTIVE');
    expect(created.secretEncrypted).not.toContain(result.secret);
    expect(created.secretEncrypted.split(':')).toHaveLength(3);
    expect(() => encryptAes256Gcm(result.secret, key)).not.toThrow();
  });

  it('promotes a legacy pending credential without rotating its secret', async () => {
    const key = randomBytes(32).toString('base64');
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const credential = {
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secretEncrypted: encryptAes256Gcm(secret, key),
      status: 'PENDING',
      userId: 'user-1',
    } as unknown as SmartOtpCredential;
    const smartOtpCredentials = {
      findOne: jest.fn().mockReturnValue(query(credential)),
      findOneAndUpdate: jest.fn().mockReturnValue(
        query({ ...credential, status: 'ACTIVE' }),
      ),
    };
    const { service } = buildService(smartOtpCredentials);
    jest.spyOn((service as any).config, 'get').mockReturnValue(key);

    await expect(service.activateSmartOtp('user-1', 'current-password')).resolves.toMatchObject({
      status: 'ACTIVE',
      secret,
    });
    expect(smartOtpCredentials.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: 'user-1' },
      expect.objectContaining({
        $set: expect.objectContaining({ status: 'ACTIVE' }),
      }),
      { returnDocument: 'after' },
    );
  });

  it('returns the concurrently-created credential instead of rotating or failing', async () => {
    const key = randomBytes(32).toString('base64');
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const racedCredential = {
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secretEncrypted: encryptAes256Gcm(secret, key),
      status: 'ACTIVE',
      userId: 'user-1',
    } as SmartOtpCredential;
    const smartOtpCredentials = {
      create: jest.fn().mockRejectedValue({ code: 11000 }),
      findOne: jest
        .fn()
        .mockReturnValueOnce(query(null))
        .mockReturnValueOnce(query(racedCredential)),
    };
    const { service } = buildService(smartOtpCredentials);
    jest.spyOn((service as any).config, 'get').mockReturnValue(key);

    await expect(service.activateSmartOtp('user-1', 'current-password')).resolves.toMatchObject({
      status: 'ACTIVE',
      secret,
    });
    expect(smartOtpCredentials.create).toHaveBeenCalledTimes(1);
    expect(smartOtpCredentials.findOne).toHaveBeenCalledTimes(2);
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

  it('keeps the credential active while recording invalid OTP failures', async () => {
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
      findOneAndUpdate: jest.fn().mockReturnValue(
        query({ ...credential, failedAttempts: 1, lockedUntil: null }),
      ),
    };
    const { service } = buildService(smartOtpCredentials);
    jest.spyOn((service as any).config, 'get').mockReturnValue(key);

    await expect(
      service.verifySmartOtp('user-1', { otp: '000000' }),
    ).rejects.toBeInstanceOf(AppException);
    expect(smartOtpCredentials.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'credential-1', status: 'ACTIVE' }),
      expect.arrayContaining([
        expect.objectContaining({ $set: expect.any(Object) }),
      ]),
      { updatePipeline: true, returnDocument: 'after' },
    );
  });

  it('blocks verification while the active credential is locked', async () => {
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
