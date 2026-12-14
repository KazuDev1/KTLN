import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { AuditLog } from '@infra/database/schemas/database.schemas';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import type {
  FineractClientApi,
  IdentityProviderClient,
} from '@integrations/integration.types';
import { KeycloakAccessTokenService } from '@integrations/keycloak-access-token.service';
import { BankingService } from '@modules/banking/banking.service';
import { FirebaseAuthService } from '@modules/firebase/firebase-auth.service';
import { StaffRefreshToken } from '@modules/staff/schemas/staff-refresh-token.schema';
import { StaffUser } from '@modules/staff/schemas/staff-user.schema';
import { User } from '@modules/users/schemas/user.schema';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Model } from 'mongoose';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { FineractClientMapping } from '../fineract/schemas/fineract-client.schema';
import { SavingsAccount } from '../fineract/schemas/savings-account.schema';
import { InvestorProfile } from '../investor/schemas/investor-profile.schema';
import { AuthDeviceService } from './auth-device.service';
import { AuthIdentityService } from './auth-identity.service';
import { AuthPasswordService } from './auth-password.service';
import { AuthRegistrationService } from './auth-registration.service';
import { AuthSessionService } from './auth-session.service';
import { AuthSmartOtpService } from './auth-smart-otp.service';
import { AuthService } from './auth.service';
import { PasswordResetOtpDeliveryService } from './password-reset-otp-delivery.service';
import { PermissionService } from './permission.service';
import { P2pDevelopmentCredential } from './schemas/p2p-development-credential.schema';
import { PasswordResetOtp } from './schemas/password-reset-otp.schema';
import { RefreshToken } from './schemas/refresh-token.schema';
import { RegistrationJob } from './schemas/registration-job.schema';
import { SmartOtpCredential } from './schemas/smart-otp-credential.schema';
import { UserDevice } from './schemas/user-device.schema';
import { StaffAuthorizationService } from './staff-authorization.service';
export function createAuthFixture(
  config: ConfigService,
  jwtService: JwtService,
  transactions: TransactionManagerService,
  users: Model<User>,
  borrowerProfiles: Model<BorrowerProfile>,
  investorProfiles: Model<InvestorProfile>,
  registrationJobs: Model<RegistrationJob>,
  developmentCredentials: Model<P2pDevelopmentCredential>,
  refreshTokens: Model<RefreshToken>,
  auditLogs: Model<AuditLog>,
  userDevices: Model<UserDevice>,
  fineractClients: Model<FineractClientMapping>,
  savingsAccounts: Model<SavingsAccount>,
  smartOtpCredentials: Model<SmartOtpCredential>,
  passwordHasher: PasswordHasher,
  identityProvider: IdentityProviderClient,
  fineractClient: FineractClientApi,
  permissionService: PermissionService,
  firebaseAuthService: FirebaseAuthService,
  keycloakAccessTokens: KeycloakAccessTokenService,
  staffUsers?: Model<StaffUser>,
  bankingService?: BankingService,
  passwordResetOtps?: Model<PasswordResetOtp>,
  passwordResetOtpDelivery?: PasswordResetOtpDeliveryService,
  staffRefreshTokens?: Model<StaffRefreshToken>,
  staffAuthorization?: StaffAuthorizationService,
) {
  const identity = new AuthIdentityService(
    config,
    users,
    borrowerProfiles,
    investorProfiles,
    developmentCredentials,
    auditLogs,
    fineractClients,
    savingsAccounts,
    passwordHasher,
    identityProvider,
    permissionService,
  );
  const authSession = new AuthSessionService(
    jwtService,
    identity,
    keycloakAccessTokens,
    staffUsers,
    staffRefreshTokens,
    staffAuthorization,
    users,
    permissionService,
    identityProvider,
    refreshTokens,
    userDevices,
    passwordHasher,
  );
  const authRegistration = new AuthRegistrationService(
    config,
    identity,
    users,
    registrationJobs,
    transactions,
    identityProvider,
    fineractClients,
    fineractClient,
    bankingService,
    developmentCredentials,
    passwordHasher,
  );
  const authPassword = new AuthPasswordService(
    users,
    passwordResetOtps,
    passwordResetOtpDelivery,
    passwordHasher,
    identity,
    developmentCredentials,
    refreshTokens,
    identityProvider,
    config,
  );
  const authDevice = new AuthDeviceService(
    identity,
    users,
    passwordHasher,
    userDevices,
    authSession,
    identityProvider,
  );
  const authSmartOtp = new AuthSmartOtpService(
    users,
    smartOtpCredentials,
    identity,
    config,
  );
  const service = new AuthService(
    identity,
    authRegistration,
    authPassword,
    authSmartOtp,
    authDevice,
    authSession,
    config,
    users,
    developmentCredentials,
    passwordHasher,
    identityProvider,
    firebaseAuthService,
  );
  return { service, identity };
}
