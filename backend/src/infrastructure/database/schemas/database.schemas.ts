import { User, UserSchema } from '@modules/users/schemas/user.schema';
import {
  RefreshToken,
  RefreshTokenSchema,
} from '@modules/auth/schemas/refresh-token.schema';
import {
  BorrowerProfile,
  BorrowerProfileSchema,
  InvestorProfile,
  InvestorProfileSchema,
} from './users';
import {
  RoleDefinition,
  RoleDefinitionSchema,
  PermissionDefinition,
  PermissionDefinitionSchema,
  P2pDevelopmentCredential,
  P2pDevelopmentCredentialSchema,
  RegistrationJob,
  RegistrationJobSchema,
  UserDevice,
  UserDeviceSchema,
  SmartOtpCredential,
  SmartOtpCredentialSchema,
} from './auth';
import {
  FineractClientMapping,
  FineractClientMappingSchema,
  SavingsAccount,
  SavingsAccountSchema,
} from './fineract';
import {
  Loan,
  LoanSchema,
  Investment,
  InvestmentSchema,
  Contract,
  ContractSchema,
} from './loans';
import { Payment, PaymentSchema } from './payments';
import {
  EkycProfile,
  EkycProfileSchema,
  EkycSession,
  EkycSessionSchema,
  EkycDocument,
  EkycDocumentSchema,
  EkycWebhookEvent,
  EkycWebhookEventSchema,
} from './ekyc';
import { Notification, NotificationSchema } from './notifications';
import { AuditLog, AuditLogSchema } from './audit';

export { User, UserSchema } from '@modules/users/schemas/user.schema';
export type { UserDocument } from '@modules/users/schemas/user.schema';
export {
  RefreshToken,
  RefreshTokenSchema,
} from '@modules/auth/schemas/refresh-token.schema';
export * from './users';
export * from './auth';
export * from './loans';
export * from './payments';
export * from './ekyc';
export * from './notifications';
export * from './audit';
export * from './fineract';
export const DATABASE_MODELS = [
  { name: User.name, schema: UserSchema },
  { name: RoleDefinition.name, schema: RoleDefinitionSchema },
  { name: PermissionDefinition.name, schema: PermissionDefinitionSchema },
  { name: RefreshToken.name, schema: RefreshTokenSchema },
  { name: BorrowerProfile.name, schema: BorrowerProfileSchema },
  { name: InvestorProfile.name, schema: InvestorProfileSchema },
  { name: Loan.name, schema: LoanSchema },
  { name: Investment.name, schema: InvestmentSchema },
  { name: Contract.name, schema: ContractSchema },
  { name: Payment.name, schema: PaymentSchema },
  { name: Notification.name, schema: NotificationSchema },
  { name: RegistrationJob.name, schema: RegistrationJobSchema },
  {
    name: P2pDevelopmentCredential.name,
    schema: P2pDevelopmentCredentialSchema,
  },
  { name: EkycProfile.name, schema: EkycProfileSchema },
  { name: EkycSession.name, schema: EkycSessionSchema },
  { name: EkycDocument.name, schema: EkycDocumentSchema },
  { name: EkycWebhookEvent.name, schema: EkycWebhookEventSchema },
  { name: UserDevice.name, schema: UserDeviceSchema },
  { name: AuditLog.name, schema: AuditLogSchema },
  { name: FineractClientMapping.name, schema: FineractClientMappingSchema },
  { name: SavingsAccount.name, schema: SavingsAccountSchema },
  { name: SmartOtpCredential.name, schema: SmartOtpCredentialSchema },
];
