/* eslint-disable @typescript-eslint/no-unnecessary-type-assertion, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/unbound-method */
// These unit tests exercise private registration helpers with partial Mongoose models.
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Model } from 'mongoose';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { InvestorProfile } from '../investor/schemas/investor-profile.schema';
import { P2pDevelopmentCredential } from './schemas/p2p-development-credential.schema';
import { RefreshToken } from './schemas/refresh-token.schema';
import { User } from '../users/schemas/user.schema';
import { RegistrationJob } from './schemas/registration-job.schema';
import { UserDevice } from './schemas/user-device.schema';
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
import { RegistrationRole } from './dto/register.dto';
import { StaffUser } from '@modules/staff/schemas/staff-user.schema';
import { StaffRefreshToken } from '@modules/staff/schemas/staff-refresh-token.schema';
import { ErrorCode } from '@common/constants/error-code.constant';
import { StaffAuthorizationService } from './staff-authorization.service';
import { staffPermissions } from '@modules/staff/constants/staff.constants';

function model<T>(): Model<T> {
  return {} as Model<T>;
}

function createService(overrides?: {
  borrowerProfiles?: Model<BorrowerProfile>;
  configValues?: Record<string, unknown>;
  investorProfiles?: Model<InvestorProfile>;
  registrationJobs?: Model<RegistrationJob>;
  staffRefreshTokens?: Model<StaffRefreshToken>;
  staffUsers?: Model<StaffUser>;
  transactions?: TransactionManagerService;
  users?: Model<User>;
}) {
  const config = {
    get: jest.fn((key: string) => {
      const values: Record<string, unknown> = {
        'app.environment': 'development',
        'auth.registrationTestOtpEnabled': true,
        'auth.registrationTestOtpValue': '123456',
        ...overrides?.configValues,
      };
      return values[key];
    }),
  } as unknown as ConfigService;
  const passwordHasher: PasswordHasher = {
    compare: jest.fn(),
    hash: jest.fn(),
  };

  return new AuthService(
    config,
    new JwtService({ secret: 'test-secret' }),
    overrides?.transactions ?? ({} as TransactionManagerService),
    overrides?.users ?? model<User>(),
    overrides?.borrowerProfiles ?? model<BorrowerProfile>(),
    overrides?.investorProfiles ?? model<InvestorProfile>(),
    overrides?.registrationJobs ?? model<RegistrationJob>(),
    model<P2pDevelopmentCredential>(),
    model<RefreshToken>(),
    model<AuditLog>(),
    model<UserDevice>(),
    model<FineractClientMapping>(),
    model<SavingsAccount>(),
    model<SmartOtpCredential>(),
    passwordHasher,
    {} as IdentityProviderClient,
    {} as FineractClientApi,
    new PermissionService(),
    {} as FirebaseAuthService,
    {} as KeycloakAccessTokenService,
    overrides?.staffUsers,
    undefined,
    undefined,
    undefined,
    overrides?.staffRefreshTokens,
    {
      permissions: async (role: 'ADMIN' | 'EMPLOYEE') => staffPermissions(role),
    } as StaffAuthorizationService,
  );
}

const validRegistration = {
  acceptedPrivacyPolicy: true,
  acceptedTerms: true,
  confirmPassword: 'Password123!',
  fullName: 'Nguyen Van A',
  otpCode: '123456',
  password: 'Password123!',
  phoneNumber: '0399614016',
  role: RegistrationRole.BORROWER,
};

describe('AuthService registration', () => {
  it('rejects an invalid development OTP before accessing persistence', async () => {
    const service = createService();

    await expect(
      service.register({
        ...validRegistration,
        otpCode: '000000',
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('accepts OTP 123456 and proceeds to persistence', async () => {
    const transactions = {
      runInTransaction: jest
        .fn()
        .mockRejectedValue(new Error('persistence marker')),
    } as unknown as TransactionManagerService;
    const users = {
      findOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(null) })),
    } as unknown as Model<User>;
    const service = createService({ transactions, users });

    await expect(service.register(validRegistration)).rejects.toThrow(
      'persistence marker',
    );
    expect(transactions.runInTransaction).toHaveBeenCalledTimes(1);
  });

  it('accepts the explicitly configured test OTP when NODE_ENV is production', async () => {
    const transactions = {
      runInTransaction: jest
        .fn()
        .mockRejectedValue(new Error('persistence marker')),
    } as unknown as TransactionManagerService;
    const users = {
      findOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(null) })),
    } as unknown as Model<User>;
    const service = createService({
      configValues: { 'app.environment': 'production' },
      transactions,
      users,
    });

    await expect(service.register(validRegistration)).rejects.toThrow(
      'persistence marker',
    );
    expect(transactions.runInTransaction).toHaveBeenCalledTimes(1);
  });

  it('keeps exactly one canonical public role through registration', () => {
    const service = createService();
    const resolveRoles = (input: object) =>
      (service as any).resolveRegistrationRoles(input);

    expect(resolveRoles({ role: RegistrationRole.BORROWER })).toEqual({
      primaryRole: RegistrationRole.BORROWER,
      roles: [RegistrationRole.BORROWER],
    });
    expect(resolveRoles({ role: RegistrationRole.INVESTOR })).toEqual({
      primaryRole: RegistrationRole.INVESTOR,
      roles: [RegistrationRole.INVESTOR],
    });
    expect(resolveRoles({ roles: ['LENDER'] })).toEqual({
      primaryRole: RegistrationRole.INVESTOR,
      roles: [RegistrationRole.INVESTOR],
    });
    expect(() => resolveRoles({ roles: ['ADMIN'] })).toThrow();
    expect(() => resolveRoles({ roles: ['BORROWER', 'INVESTOR'] })).toThrow();
    expect(() =>
      resolveRoles({ role: RegistrationRole.BORROWER, roles: ['LENDER'] }),
    ).toThrow();
  });

  it('creates only the profile associated with the canonical role', async () => {
    const borrowerProfiles = {
      updateOne: jest.fn().mockResolvedValue({}),
    } as unknown as Model<BorrowerProfile>;
    const investorProfiles = {
      updateOne: jest.fn().mockResolvedValue({}),
    } as unknown as Model<InvestorProfile>;
    const service = createService({ borrowerProfiles, investorProfiles });

    await (service as any).ensureRoleProfiles({} as never, 'user-id', [
      RegistrationRole.BORROWER,
    ]);
    expect(borrowerProfiles.updateOne).toHaveBeenCalledTimes(1);
    expect(investorProfiles.updateOne).not.toHaveBeenCalled();

    await (service as any).ensureRoleProfiles({} as never, 'investor-id', [
      RegistrationRole.INVESTOR,
    ]);
    expect(investorProfiles.updateOne).toHaveBeenCalledTimes(1);
  });

  it('rejects an active account even when the request supplies an idempotency key', async () => {
    const transactions = {
      runInTransaction: jest.fn(),
    } as unknown as TransactionManagerService;
    const users = {
      findOne: jest.fn(() => ({
        exec: jest.fn().mockResolvedValue({ id: 'user-id', status: 'ACTIVE' }),
      })),
    } as unknown as Model<User>;
    const registrationJobs = {
      findOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(null) })),
    } as unknown as Model<RegistrationJob>;
    const service = createService({ registrationJobs, transactions, users });

    await expect(
      service.register({
        ...validRegistration,
        idempotencyKey: 'retry-key-123',
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(transactions.runInTransaction).not.toHaveBeenCalled();
  });
});

describe('AuthService staff session validation', () => {
  it('uses current staff role and requires the backing session to remain active', async () => {
    const jwt = new JwtService({ secret: 'test-secret' });
    const staff = {
      email: 'operator@example.com',
      id: 'staff-1',
      role: 'EMPLOYEE',
      status: 'ACTIVE',
    } as StaffUser;
    const staffUsers = {
      findOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(staff) })),
    } as unknown as Model<StaffUser>;
    const exists = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ id: 'stok_session' }),
    });
    const staffRefreshTokens = {
      exists,
    } as unknown as Model<StaffRefreshToken>;
    const service = createService({ staffRefreshTokens, staffUsers });
    const accessToken = await jwt.signAsync({
      actorType: 'STAFF',
      role: 'ADMIN',
      sessionId: 'stok_session',
      sub: 'staff-1',
      tokenType: 'staff_access',
    });

    await expect(
      service.validateAccessToken(accessToken),
    ).resolves.toMatchObject({
      actorType: 'STAFF',
      role: 'EMPLOYEE',
      roles: ['EMPLOYEE'],
      status: 'ACTIVE',
    });
    expect(exists).toHaveBeenCalledTimes(1);

    exists.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    await expect(
      service.validateAccessToken(accessToken),
    ).rejects.toMatchObject({
      code: ErrorCode.AUTH_TOKEN_INVALID,
    });
  });
});
