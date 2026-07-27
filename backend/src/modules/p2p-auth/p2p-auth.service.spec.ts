import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '@infra/database/prisma.service';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import type {
  FineractClientApi,
  IdentityProviderClient,
} from '@integrations/integration.types';
import { FirebaseAuthService } from '@modules/firebase/firebase-auth.service';
import { PermissionService } from './permission.service';
import { P2pAuthService } from './p2p-auth.service';

describe('P2pAuthService registration', () => {
  it('registers a user with the development OTP without Firebase', async () => {
    const now = new Date();
    const pendingUser = {
      createdAt: now,
      dateOfBirth: new Date('2000-01-01T00:00:00.000Z'),
      ekycStatus: 'NOT_STARTED',
      enabled: true,
      fineractAccountNo: null,
      fineractClientId: null,
      firebaseUid: null,
      fullName: 'Nguyen Van A',
      id: 'p2p-user-1',
      keycloakUserId: null,
      phoneNumber: '+84399614016',
      phoneVerified: true,
      primaryRole: 'BORROWER',
      roles: [{ role: 'BORROWER' }, { role: 'LENDER' }],
      status: 'PENDING_REGISTRATION',
    };
    const activeUser = {
      ...pendingUser,
      fineractAccountNo: 'DEV-p2p-user',
      fineractClientId: 'fineract-1',
      keycloakUserId: 'identity-1',
      status: 'ACTIVE',
    };

    const transactionClient = {
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      borrowerProfile: { upsert: jest.fn().mockResolvedValue({}) },
      investorProfile: { upsert: jest.fn().mockResolvedValue({}) },
      p2pDevelopmentCredential: {
        upsert: jest.fn().mockResolvedValue({}),
      },
      p2pUser: {
        create: jest.fn().mockResolvedValue(pendingUser),
        findUnique: jest.fn().mockResolvedValue(null),
        update: jest
          .fn()
          .mockResolvedValueOnce(pendingUser)
          .mockResolvedValueOnce(activeUser),
      },
      registrationJob: {
        update: jest.fn().mockResolvedValue({}),
        upsert: jest.fn().mockResolvedValue({
          correlationId: 'correlation-1',
          id: 'job-1',
        }),
      },
    };
    const prismaMock = {
      ...transactionClient,
      $transaction: jest.fn(
        (operation: (client: typeof transactionClient) => Promise<unknown>) =>
          operation(transactionClient),
      ),
    };
    const config = {
      get: jest.fn((key: string) => {
        const values: Record<string, string> = {
          'app.environment': 'development',
          'auth.registrationTestOtp': '123456',
          'integrations.identityProvider': 'development',
        };
        return values[key];
      }),
    } as unknown as ConfigService;
    const passwordHasher: PasswordHasher = {
      compare: jest.fn().mockResolvedValue(true),
      hash: jest.fn().mockResolvedValue('hashed-password'),
    };
    const createIdentityUser = jest.fn().mockResolvedValue({
      id: 'identity-1',
      phoneNumber: '+84399614016',
    });
    const identityProvider: IdentityProviderClient = {
      createUser: createIdentityUser,
      disableUser: jest.fn().mockResolvedValue(undefined),
      findUserByPhone: jest.fn().mockResolvedValue(null),
    };
    const createFineractClient = jest.fn().mockResolvedValue({
      accountNo: 'DEV-p2p-user',
      id: 'fineract-1',
    });
    const fineractClient: FineractClientApi = {
      createClient: createFineractClient,
      findClientByExternalId: jest.fn().mockResolvedValue(null),
    };
    const verifyFirebaseToken = jest.fn();
    const firebaseAuth = {
      verifyFirebaseToken,
    } as unknown as FirebaseAuthService;
    const service = new P2pAuthService(
      config,
      new JwtService({ secret: 'test-secret' }),
      prismaMock as unknown as PrismaService,
      passwordHasher,
      identityProvider,
      fineractClient,
      new PermissionService(),
      firebaseAuth,
    );

    await expect(
      service.register({
        acceptedPrivacyPolicy: true,
        acceptedTerms: true,
        confirmPassword: 'Password123!',
        dateOfBirth: new Date('2000-01-01T00:00:00.000Z'),
        fullName: 'Nguyen Van A',
        otpCode: '123456',
        password: 'Password123!',
        phoneNumber: '0399614016',
        roles: ['BORROWER', 'LENDER'],
      }),
    ).resolves.toMatchObject({
      id: 'p2p-user-1',
      phoneNumber: '+84399614016',
      status: 'ACTIVE',
    });

    expect(verifyFirebaseToken).not.toHaveBeenCalled();
    expect(createIdentityUser).toHaveBeenCalled();
    expect(createFineractClient).toHaveBeenCalled();
  });
});
