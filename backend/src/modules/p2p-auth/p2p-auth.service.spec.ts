import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Model } from 'mongoose';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import {
  AuditLog,
  BorrowerProfile,
  InvestorProfile,
  P2pDevelopmentCredential,
  P2pRefreshToken,
  P2pUser,
  RegistrationJob,
  UserDevice,
  FineractClientMapping,
  SavingsAccount,
  SmartOtpCredential,
} from '@infra/database/schemas/database.schemas';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import type {
  FineractClientApi,
  IdentityProviderClient,
} from '@integrations/integration.types';
import { FirebaseAuthService } from '@modules/firebase/firebase-auth.service';
import { PermissionService } from './permission.service';
import { P2pAuthService } from './p2p-auth.service';
import { RegistrationRole } from './dto/register.dto';

function model<T>(): Model<T> {
  return {} as Model<T>;
}

describe('P2pAuthService registration', () => {
  it('rejects an invalid development OTP before accessing persistence', async () => {
    const config = {
      get: jest.fn((key: string) => {
        const values: Record<string, string> = {
          'app.environment': 'development',
          'auth.registrationTestOtp': '123456',
        };
        return values[key];
      }),
    } as unknown as ConfigService;
    const passwordHasher: PasswordHasher = {
      compare: jest.fn(),
      hash: jest.fn(),
    };
    const identityProvider = {} as IdentityProviderClient;
    const fineractClient = {} as FineractClientApi;

    const service = new P2pAuthService(
      config,
      new JwtService({ secret: 'test-secret' }),
      {} as TransactionManagerService,
      model<P2pUser>(),
      model<BorrowerProfile>(),
      model<InvestorProfile>(),
      model<RegistrationJob>(),
      model<P2pDevelopmentCredential>(),
      model<P2pRefreshToken>(),
      model<AuditLog>(),
      model<UserDevice>(),
      model<FineractClientMapping>(),
      model<SavingsAccount>(),
      model<SmartOtpCredential>(),
      passwordHasher,
      identityProvider,
      fineractClient,
      new PermissionService(),
      {} as FirebaseAuthService,
    );

    await expect(
      service.register({
        acceptedPrivacyPolicy: true,
        acceptedTerms: true,
        confirmPassword: 'Password123!',
        fullName: 'Nguyen Van A',
        otpCode: '000000',
        password: 'Password123!',
        phoneNumber: '0399614016',
        role: RegistrationRole.BORROWER,
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
