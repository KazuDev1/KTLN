import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import {
  HydratedDocument,
  Schema as MongooseSchema,
  SchemaTypes,
  Types,
} from 'mongoose';
import {
  CONTRACT_STATUSES,
  CONTRACT_TYPES,
  EKYC_DOCUMENT_SIDES,
  EKYC_STATUSES,
  EMPLOYMENT_STATUSES,
  INVESTMENT_STATUSES,
  INVESTMENT_TIERS,
  LOAN_STATUSES,
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
  PERMISSION_CODES,
  P2P_ROLE_CODES,
  P2P_USER_STATUSES,
  REGISTRATION_PROVISIONING_STATUSES,
  RISK_TOLERANCES,
  ROLE_CODES,
  USER_STATUSES,
} from './database.enums';
import type {
  ContractStatus,
  ContractType,
  EkycDocumentSide,
  EkycStatus,
  EmploymentStatus,
  InvestmentStatus,
  InvestmentTier,
  LoanStatus,
  PaymentStatus,
  PaymentType,
  PermissionCode,
  P2pRoleCode,
  P2pUserStatus,
  RegistrationProvisioningStatus,
  RiskTolerance,
  RoleCode,
  UserStatus,
} from './database.enums';

function normalizeBson(value: unknown): unknown {
  if (value instanceof Types.Decimal128) return value.toString();
  if (Array.isArray(value)) return value.map(normalizeBson);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, normalizeBson(item)]),
    );
  }
  return value;
}

function configureSchema<T>(schema: MongooseSchema<T>): MongooseSchema<T> {
  schema.set('versionKey', false);
  schema.set('toJSON', {
    transform: (_document, returned) => {
      delete returned._id;
      return normalizeBson(returned) as typeof returned;
    },
  });
  return schema;
}

abstract class PublicDocument {
  @Prop({ default: randomUUID, index: true, required: true, unique: true })
  id!: string;

  createdAt!: Date;
  updatedAt!: Date;
}

@Schema({ collection: 'users', timestamps: true })
export class User extends PublicDocument {
  @Prop({
    lowercase: true,
    required: true,
    trim: true,
  })
  email!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, select: false })
  passwordHash!: string;

  @Prop({ default: 'ACTIVE', enum: USER_STATUSES, index: true, type: String })
  status!: UserStatus;

  @Prop({ default: [], enum: ROLE_CODES, type: [String] })
  roles!: RoleCode[];

  @Prop({ default: [], enum: PERMISSION_CODES, type: [String] })
  permissions!: PermissionCode[];
}
export type UserDocument = HydratedDocument<User>;
export const UserSchema = configureSchema(SchemaFactory.createForClass(User));
// `users` is shared by the back-office and lending identities.  A partial
// index lets a phone-only registration exist until an optional email is added.
UserSchema.index(
  { email: 1 },
  {
    partialFilterExpression: { email: { $type: 'string' } },
    unique: true,
  },
);

@Schema({ collection: 'roles', timestamps: true })
export class RoleDefinition extends PublicDocument {
  @Prop({ enum: ROLE_CODES, required: true, type: String, unique: true })
  code!: RoleCode;

  @Prop({ required: true })
  description!: string;

  @Prop({ default: [], enum: PERMISSION_CODES, type: [String] })
  permissions!: PermissionCode[];
}
export const RoleDefinitionSchema = configureSchema(
  SchemaFactory.createForClass(RoleDefinition),
);

@Schema({ collection: 'permissions', timestamps: true })
export class PermissionDefinition extends PublicDocument {
  @Prop({ enum: PERMISSION_CODES, required: true, type: String, unique: true })
  code!: PermissionCode;

  @Prop({ required: true })
  description!: string;
}
export const PermissionDefinitionSchema = configureSchema(
  SchemaFactory.createForClass(PermissionDefinition),
);

@Schema({ collection: 'refresh_tokens', timestamps: true })
export class RefreshToken extends PublicDocument {
  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ required: true, select: false, unique: true })
  tokenHash!: string;

  @Prop({ index: true, required: true })
  expiresAt!: Date;

  @Prop({ default: null, index: true, type: Date })
  revokedAt!: Date | null;
}
export const RefreshTokenSchema = configureSchema(
  SchemaFactory.createForClass(RefreshToken),
);

@Schema({ collection: 'users', timestamps: true })
export class P2pUser extends PublicDocument {
  @Prop({ lowercase: true, trim: true, type: String })
  username!: string | null;

  @Prop({ required: true, trim: true })
  phoneNumber!: string;

  @Prop({
    lowercase: true,
    trim: true,
    type: String,
  })
  email!: string | null;

  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ default: null, type: Date })
  dateOfBirth!: Date | null;

  @Prop({ default: null, type: String })
  gender!: string | null;

  @Prop({
    default: 'PENDING_REGISTRATION',
    enum: P2P_USER_STATUSES,
    index: true,
    type: String,
  })
  status!: P2pUserStatus;

  @Prop({ default: 'BORROWER', enum: P2P_ROLE_CODES, type: String })
  primaryRole!: P2pRoleCode;

  @Prop({ default: [], enum: P2P_ROLE_CODES, type: [String] })
  roles!: P2pRoleCode[];

  @Prop({ default: false })
  phoneVerified!: boolean;

  @Prop({ default: false })
  emailVerified!: boolean;

  @Prop({ type: String })
  firebaseUid!: string | null;

  @Prop({ default: true })
  enabled!: boolean;

  @Prop({ type: String })
  keycloakUserId!: string | null;

  @Prop({ type: String })
  fineractClientId!: string | null;

  @Prop({ default: null, type: String })
  fineractAccountNo!: string | null;

  @Prop({ default: null, type: Date })
  fineractActivatedAt!: Date | null;

  @Prop({ default: null, type: String })
  fineractExternalId!: string | null;

  @Prop({ default: null, type: Number })
  fineractOfficeId!: number | null;

  @Prop({ default: null, type: String })
  fineractSavingsAccountId!: string | null;

  @Prop({ default: null, type: String })
  fineractSavingsProductId!: string | null;

  @Prop({ default: null, type: String })
  fineractStatus!: string | null;

  @Prop({
    default: 'NOT_STARTED',
    enum: EKYC_STATUSES,
    index: true,
    type: String,
  })
  ekycStatus!: EkycStatus;

  @Prop({ default: null, type: Date })
  lastLoginAt!: Date | null;

  @Prop({ default: null, select: false, type: String })
  transactionPinHash!: string | null;

  @Prop({ default: null, type: Date })
  deletedAt!: Date | null;

  @Prop({ default: 0 })
  version!: number;
}
export type P2pUserDocument = HydratedDocument<P2pUser>;
export const P2pUserSchema = configureSchema(
  SchemaFactory.createForClass(P2pUser),
);
P2pUserSchema.index({ createdAt: -1 });
P2pUserSchema.index(
  { phoneNumber: 1 },
  {
    partialFilterExpression: { phoneNumber: { $type: 'string' } },
    unique: true,
  },
);
P2pUserSchema.index(
  { email: 1 },
  {
    partialFilterExpression: { email: { $type: 'string' } },
    unique: true,
  },
);
P2pUserSchema.index(
  { username: 1 },
  {
    partialFilterExpression: { username: { $type: 'string' } },
    unique: true,
  },
);
P2pUserSchema.index(
  { firebaseUid: 1 },
  {
    partialFilterExpression: { firebaseUid: { $type: 'string' } },
    unique: true,
  },
);
P2pUserSchema.index(
  { keycloakUserId: 1 },
  {
    partialFilterExpression: { keycloakUserId: { $type: 'string' } },
    unique: true,
  },
);
P2pUserSchema.index(
  { fineractClientId: 1 },
  {
    partialFilterExpression: { fineractClientId: { $type: 'string' } },
    unique: true,
  },
);

@Schema({ collection: 'borrower_profiles', timestamps: true })
export class BorrowerProfile extends PublicDocument {
  @Prop({ required: true, unique: true })
  userId!: string;

  @Prop({ default: null, type: String })
  identityCardNumber!: string | null;

  @Prop({
    default: null,
    enum: [...EMPLOYMENT_STATUSES, null],
    type: String,
  })
  employmentStatus!: EmploymentStatus | null;

  @Prop({ default: null, type: String })
  employerName!: string | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  monthlyIncome!: Types.Decimal128 | null;

  @Prop({ default: null, type: Number })
  creditScore!: number | null;

  @Prop({ default: null, type: Date })
  creditScoreUpdatedAt!: Date | null;
}
export const BorrowerProfileSchema = configureSchema(
  SchemaFactory.createForClass(BorrowerProfile),
);

@Schema({ collection: 'investor_profiles', timestamps: true })
export class InvestorProfile extends PublicDocument {
  @Prop({ required: true, unique: true })
  userId!: string;

  @Prop({ default: null, type: String })
  bankAccount!: string | null;

  @Prop({ default: null, type: String })
  bankName!: string | null;

  @Prop({ default: null, type: Date })
  bankVerifiedAt!: Date | null;

  @Prop({ default: null, enum: [...RISK_TOLERANCES, null], type: String })
  riskTolerance!: RiskTolerance | null;

  @Prop({ default: 'BASIC', enum: INVESTMENT_TIERS, type: String })
  investmentTier!: InvestmentTier;

  @Prop({ default: null, type: Date })
  riskAssessmentAt!: Date | null;
}
export const InvestorProfileSchema = configureSchema(
  SchemaFactory.createForClass(InvestorProfile),
);

@Schema({ collection: 'loans', timestamps: true })
export class Loan extends PublicDocument {
  @Prop({ index: true, required: true })
  borrowerId!: string;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  amount!: Types.Decimal128;

  @Prop({
    default: () => Types.Decimal128.fromString('0.00'),
    type: SchemaTypes.Decimal128,
  })
  fundedAmount!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  outstandingPrincipal!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  annualInterestRate!: Types.Decimal128;

  @Prop({ required: true })
  termMonths!: number;

  @Prop({ required: true, trim: true })
  purpose!: string;

  @Prop({
    default: 'DRAFT',
    enum: LOAN_STATUSES,
    index: true,
    type: String,
  })
  status!: LoanStatus;

  @Prop({ type: String })
  fineractLoanId!: string | null;

  @Prop({ default: null, type: String })
  blockchainTxId!: string | null;

  @Prop({ default: null, type: Date })
  submittedAt!: Date | null;

  @Prop({ default: null, type: Date })
  approvedAt!: Date | null;

  @Prop({ default: null, type: Date })
  settledAt!: Date | null;
}
export const LoanSchema = configureSchema(SchemaFactory.createForClass(Loan));
LoanSchema.index({ borrowerId: 1, status: 1, createdAt: -1 });
LoanSchema.index({ status: 1, createdAt: -1 });
LoanSchema.index(
  { fineractLoanId: 1 },
  {
    partialFilterExpression: { fineractLoanId: { $type: 'string' } },
    unique: true,
  },
);

@Schema({ collection: 'investments', timestamps: true })
export class Investment extends PublicDocument {
  @Prop({ index: true, required: true })
  investorId!: string;

  @Prop({ index: true, required: true })
  loanId!: string;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  amount!: Types.Decimal128;

  @Prop({
    default: 'PENDING',
    enum: INVESTMENT_STATUSES,
    index: true,
    type: String,
  })
  status!: InvestmentStatus;

  @Prop({ default: null, type: String })
  blockchainTxId!: string | null;
}
export const InvestmentSchema = configureSchema(
  SchemaFactory.createForClass(Investment),
);
InvestmentSchema.index({ investorId: 1, status: 1, createdAt: -1 });

@Schema({ collection: 'contracts', timestamps: true })
export class Contract extends PublicDocument {
  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ default: null, index: true, type: String })
  loanId!: string | null;

  @Prop({ default: null, index: true, type: String })
  investmentId!: string | null;

  @Prop({ enum: CONTRACT_TYPES, required: true, type: String })
  type!: ContractType;

  @Prop({ default: 'PENDING', enum: CONTRACT_STATUSES, type: String })
  status!: ContractStatus;

  @Prop({ required: true })
  documentHash!: string;

  @Prop({ default: null, type: String })
  blockchainTxId!: string | null;

  @Prop({ default: null, type: Date })
  signedAt!: Date | null;
}
export const ContractSchema = configureSchema(
  SchemaFactory.createForClass(Contract),
);
ContractSchema.index({ userId: 1, type: 1, createdAt: -1 });

@Schema({ collection: 'payments', timestamps: true })
export class Payment extends PublicDocument {
  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ default: null, index: true, type: String })
  loanId!: string | null;

  @Prop({ default: null, type: String })
  investmentId!: string | null;

  @Prop({ enum: PAYMENT_TYPES, required: true, type: String })
  type!: PaymentType;

  @Prop({
    default: 'PENDING',
    enum: PAYMENT_STATUSES,
    index: true,
    type: String,
  })
  status!: PaymentStatus;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  amount!: Types.Decimal128;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  principalAmount!: Types.Decimal128 | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  interestAmount!: Types.Decimal128 | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  penaltyAmount!: Types.Decimal128 | null;

  @Prop({ type: String })
  externalReference!: string | null;

  @Prop({ default: null, type: String })
  blockchainTxId!: string | null;

  @Prop({ default: null, type: Date })
  dueAt!: Date | null;

  @Prop({ default: null, type: Date })
  completedAt!: Date | null;
}
export const PaymentSchema = configureSchema(
  SchemaFactory.createForClass(Payment),
);
PaymentSchema.index({ userId: 1, status: 1, createdAt: -1 });
PaymentSchema.index({ loanId: 1, dueAt: 1 });
PaymentSchema.index(
  { externalReference: 1 },
  {
    partialFilterExpression: { externalReference: { $type: 'string' } },
    unique: true,
  },
);

@Schema({ collection: 'notifications', timestamps: true })
export class Notification extends PublicDocument {
  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ required: true })
  type!: string;

  @Prop({ required: true })
  title!: string;

  @Prop({ required: true })
  body!: string;

  @Prop({ default: null, type: MongooseSchema.Types.Mixed })
  data!: Record<string, unknown> | null;

  @Prop({ default: null, type: Date })
  readAt!: Date | null;
}
export const NotificationSchema = configureSchema(
  SchemaFactory.createForClass(Notification),
);
NotificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });

@Schema({ collection: 'registration_jobs', timestamps: true })
export class RegistrationJob extends PublicDocument {
  @Prop({ required: true, unique: true })
  correlationId!: string;

  @Prop({ type: String })
  idempotencyKey!: string | null;

  @Prop({ required: true, unique: true })
  userId!: string;

  @Prop({
    default: 'STARTED',
    enum: REGISTRATION_PROVISIONING_STATUSES,
    index: true,
    type: String,
  })
  status!: RegistrationProvisioningStatus;

  @Prop({ default: null, type: String })
  keycloakUserId!: string | null;

  @Prop({ default: null, type: String })
  fineractClientId!: string | null;

  @Prop({ default: 0 })
  attemptCount!: number;

  @Prop({ default: null, type: String })
  lastErrorCode!: string | null;

  @Prop({ default: false })
  compensationRequired!: boolean;
}
export const RegistrationJobSchema = configureSchema(
  SchemaFactory.createForClass(RegistrationJob),
);
RegistrationJobSchema.index(
  { idempotencyKey: 1 },
  {
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
    unique: true,
  },
);

@Schema({ collection: 'development_credentials', timestamps: true })
export class P2pDevelopmentCredential {
  @Prop({ required: true, unique: true })
  userId!: string;

  @Prop({ required: true, select: false })
  passwordHash!: string;

  createdAt!: Date;
  updatedAt!: Date;
}
export const P2pDevelopmentCredentialSchema = configureSchema(
  SchemaFactory.createForClass(P2pDevelopmentCredential),
);

@Schema({ collection: 'refresh_tokens', timestamps: true })
export class P2pRefreshToken extends PublicDocument {
  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ required: true, select: false, unique: true })
  tokenHash!: string;

  @Prop({ index: true, required: true })
  expiresAt!: Date;

  @Prop({ default: null, index: true, type: Date })
  revokedAt!: Date | null;
}
export const P2pRefreshTokenSchema = configureSchema(
  SchemaFactory.createForClass(P2pRefreshToken),
);

@Schema({ collection: 'ekyc_profiles', timestamps: true })
export class EkycProfile extends PublicDocument {
  @Prop({ default: randomUUID, required: true, unique: true })
  publicId!: string;

  @Prop({ required: true, unique: true })
  userId!: string;

  @Prop({ required: true })
  provider!: string;

  @Prop({ type: String })
  providerSessionId!: string | null;

  @Prop({ default: null, type: String })
  providerReferenceId!: string | null;

  @Prop({
    default: 'NOT_STARTED',
    enum: EKYC_STATUSES,
    index: true,
    type: String,
  })
  status!: EkycStatus;

  @Prop({ default: null, type: String })
  documentType!: string | null;

  @Prop({ default: null, type: String })
  citizenIdMasked!: string | null;

  @Prop({ default: null, select: false, type: String })
  citizenIdHash!: string | null;

  @Prop({ default: null, type: String })
  fullName!: string | null;

  @Prop({ default: null, type: Date })
  dateOfBirth!: Date | null;

  @Prop({ default: null, type: String })
  gender!: string | null;

  @Prop({ default: null, type: String })
  nationality!: string | null;

  @Prop({ default: null, type: String })
  permanentAddress!: string | null;

  @Prop({ default: null, type: String })
  currentAddress!: string | null;

  @Prop({ default: null, type: Date })
  issueDate!: Date | null;

  @Prop({ default: null, type: String })
  issuePlace!: string | null;

  @Prop({ default: null, type: Date })
  expiryDate!: Date | null;

  @Prop({ default: null, type: Boolean })
  livenessResult!: boolean | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  faceMatchScore!: Types.Decimal128 | null;

  @Prop({ default: null, type: String })
  rejectionCode!: string | null;

  @Prop({ default: null, type: String })
  rejectionReason!: string | null;

  @Prop({ default: null, index: true, type: String })
  reviewerId!: string | null;

  @Prop({ default: null, type: String })
  updateRequestReason!: string | null;

  @Prop({ default: null, type: Date })
  submittedAt!: Date | null;

  @Prop({ default: null, type: Date })
  reviewedAt!: Date | null;

  @Prop({ default: null, type: Date })
  approvedAt!: Date | null;

  @Prop({ default: null, type: Date })
  expiredAt!: Date | null;

  @Prop({ default: null, type: Date })
  consentAcceptedAt!: Date | null;

  @Prop({ default: 0 })
  retryCount!: number;

  @Prop({ default: 0 })
  version!: number;
}
export const EkycProfileSchema = configureSchema(
  SchemaFactory.createForClass(EkycProfile),
);
EkycProfileSchema.index(
  { providerSessionId: 1 },
  {
    partialFilterExpression: { providerSessionId: { $type: 'string' } },
    unique: true,
  },
);

@Schema({ collection: 'ekyc_sessions', timestamps: true })
export class EkycSession extends PublicDocument {
  @Prop({ index: true, required: true })
  profileId!: string;

  @Prop({ required: true, unique: true })
  providerSessionId!: string;

  @Prop({
    default: 'IN_PROGRESS',
    enum: EKYC_STATUSES,
    index: true,
    type: String,
  })
  status!: EkycStatus;

  @Prop({ index: true, required: true })
  expiresAt!: Date;

  @Prop({ default: null, type: Date })
  submittedAt!: Date | null;
}
export const EkycSessionSchema = configureSchema(
  SchemaFactory.createForClass(EkycSession),
);

@Schema({ collection: 'ekyc_documents', timestamps: true })
export class EkycDocument extends PublicDocument {
  @Prop({ index: true, required: true })
  sessionId!: string;

  @Prop({ enum: EKYC_DOCUMENT_SIDES, required: true, type: String })
  side!: EkycDocumentSide;

  @Prop({ required: true })
  storageReference!: string;

  @Prop({ default: null, type: String })
  checksum!: string | null;

  @Prop({ default: null, type: String })
  contentType!: string | null;

  @Prop({ default: null, type: Number })
  fileSize!: number | null;
}
export const EkycDocumentSchema = configureSchema(
  SchemaFactory.createForClass(EkycDocument),
);
EkycDocumentSchema.index({ sessionId: 1, side: 1 }, { unique: true });

@Schema({ collection: 'ekyc_webhook_events', timestamps: true })
export class EkycWebhookEvent extends PublicDocument {
  @Prop({ index: true, required: true })
  sessionId!: string;

  @Prop({ required: true, unique: true })
  providerEventId!: string;

  @Prop({ required: true })
  eventType!: string;
}
export const EkycWebhookEventSchema = configureSchema(
  SchemaFactory.createForClass(EkycWebhookEvent),
);

@Schema({
  collection: 'audit_logs',
  timestamps: { createdAt: true, updatedAt: false },
})
export class AuditLog {
  @Prop({ default: randomUUID, required: true, unique: true })
  id!: string;

  @Prop({ default: null, index: true, type: String })
  actorUserId!: string | null;

  @Prop({ required: true })
  action!: string;

  @Prop({ required: true })
  targetType!: string;

  @Prop({ required: true })
  targetId!: string;

  @Prop({ required: true })
  result!: string;

  @Prop({ default: null, type: String })
  correlationId!: string | null;

  @Prop({ default: null, type: MongooseSchema.Types.Mixed })
  metadata!: Record<string, unknown> | null;

  createdAt!: Date;
}
export const AuditLogSchema = configureSchema(
  SchemaFactory.createForClass(AuditLog),
);
AuditLogSchema.index({ createdAt: -1 });

export const DATABASE_MODELS = [
  { name: User.name, schema: UserSchema },
  { name: RoleDefinition.name, schema: RoleDefinitionSchema },
  { name: PermissionDefinition.name, schema: PermissionDefinitionSchema },
  { name: RefreshToken.name, schema: RefreshTokenSchema },
  { name: P2pUser.name, schema: P2pUserSchema },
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
  { name: P2pRefreshToken.name, schema: P2pRefreshTokenSchema },
  { name: EkycProfile.name, schema: EkycProfileSchema },
  { name: EkycSession.name, schema: EkycSessionSchema },
  { name: EkycDocument.name, schema: EkycDocumentSchema },
  { name: EkycWebhookEvent.name, schema: EkycWebhookEventSchema },
  { name: AuditLog.name, schema: AuditLogSchema },
];
