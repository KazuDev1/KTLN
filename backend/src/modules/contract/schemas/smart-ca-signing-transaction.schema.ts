import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

const SMART_CA_TRANSACTION_STATUSES = [
  'CREATED',
  'PENDING_USER_CONFIRMATION',
  'SIGNED',
  'FAILED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type SmartCaTransactionStatus =
  (typeof SMART_CA_TRANSACTION_STATUSES)[number];

@Schema({ collection: 'smart_ca_signing_transactions', timestamps: true })
export class SmartCaSigningTransaction extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('sca'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ required: true, index: true, type: String })
  borrowerId!: string;

  @Prop({ required: true, index: true, type: String })
  loanId!: string;

  @Prop({ required: true, type: String })
  contractId!: string;

  @Prop({ required: true, type: Number })
  contractVersion!: number;

  @Prop({ required: true, type: String })
  contractHash!: string;

  @Prop({
    default: 'LOAN_APPLICATION_SIGN',
    enum: ['LOAN_APPLICATION_SIGN', 'LOAN_FUNDED_SIGN', 'INVESTMENT_SIGN'],
    type: String,
  })
  action!: 'LOAN_APPLICATION_SIGN' | 'LOAN_FUNDED_SIGN' | 'INVESTMENT_SIGN';

  @Prop({ required: true, type: String })
  provider!: 'VNPT_SMART_CA' | 'VNPT_SMART_CA_MOCK';

  @Prop({ sparse: true, unique: true, type: String })
  providerTransactionId?: string | null;

  @Prop({ required: true, sparse: true, unique: true, type: String })
  refTranId!: string;

  @Prop({ default: null, type: String })
  credentialId!: string | null;

  @Prop({ default: null, type: Number })
  providerStatus!: number | null;

  @Prop({ default: null, type: String })
  providerStatusDescription!: string | null;

  @Prop({ default: null, type: Date })
  notifyReceivedAt!: Date | null;

  @Prop({ default: null, type: Date })
  lastPolledAt!: Date | null;

  @Prop({ default: 0, min: 0, type: Number })
  pollAttempts!: number;

  @Prop({ default: null, type: Date })
  completedAt!: Date | null;

  @Prop({ default: null, type: String })
  signedDocumentObjectKey!: string | null;

  @Prop({ default: null, type: String })
  signedDocumentHash!: string | null;

  @Prop({ default: null, min: 0, type: Number })
  signedDocumentSizeBytes!: number | null;

  @Prop({
    default: null,
    enum: ['DATA_SIGNED', 'URL', 'DETACHED_SIGNATURE'],
    type: String,
  })
  signedDocumentSource!: 'DATA_SIGNED' | 'URL' | 'DETACHED_SIGNATURE' | null;

  @Prop({
    default: 'NOT_VERIFIED',
    enum: ['NOT_VERIFIED', 'STRUCTURALLY_VALID', 'CRYPTOGRAPHICALLY_VERIFIED'],
    type: String,
  })
  signedDocumentVerificationStatus!:
    | 'NOT_VERIFIED'
    | 'STRUCTURALLY_VALID'
    | 'CRYPTOGRAPHICALLY_VERIFIED';

  @Prop({ default: null, type: Date })
  signedDocumentStorageVerifiedAt!: Date | null;

  @Prop({ default: null, type: String })
  failureCode!: string | null;

  @Prop({ default: null, type: Date })
  reconciliationRequiredAt!: Date | null;

  @Prop({
    default: 'NOT_REQUIRED',
    enum: ['NOT_REQUIRED', 'REQUIRED', 'COMPLETED'],
    type: String,
  })
  reconciliationStatus!: 'NOT_REQUIRED' | 'REQUIRED' | 'COMPLETED';

  @Prop({
    default: 'PENDING_USER_CONFIRMATION',
    enum: SMART_CA_TRANSACTION_STATUSES,
    index: true,
    type: String,
  })
  status!: SmartCaTransactionStatus;

  @Prop({
    required: true,
    enum: ['MOCK', 'DEVELOPMENT', 'PRODUCTION'],
    type: String,
  })
  environment!: 'MOCK' | 'DEVELOPMENT' | 'PRODUCTION';

  @Prop({
    required: true,
    enum: ['MOCK', 'DEVELOPMENT', 'PRODUCTION'],
    type: String,
  })
  certificateEnvironment!: 'MOCK' | 'DEVELOPMENT' | 'PRODUCTION';

  @Prop({ default: null, type: String })
  certificateSerial!: string | null;

  @Prop({ default: null, type: String })
  certificateSubject!: string | null;

  @Prop({ default: null, type: String })
  certificateIssuer!: string | null;

  @Prop({
    default: null,
    enum: ['NOT_AVAILABLE_IN_MOCK', 'PROVIDER_ISSUED'],
    type: String,
  })
  certificateStatus!: 'NOT_AVAILABLE_IN_MOCK' | 'PROVIDER_ISSUED' | null;

  @Prop({ default: null, type: String })
  signatureValueReference!: string | null;

  @Prop({ default: null, type: Date })
  signedAt!: Date | null;

  @Prop({ required: true, type: Date })
  expiresAt!: Date;
}

export const SmartCaSigningTransactionSchema = configureSchema(
  SchemaFactory.createForClass(SmartCaSigningTransaction),
);

SmartCaSigningTransactionSchema.index({
  borrowerId: 1,
  loanId: 1,
  contractId: 1,
  status: 1,
  createdAt: -1,
});
SmartCaSigningTransactionSchema.index(
  { borrowerId: 1, loanId: 1, contractId: 1, contractVersion: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['CREATED', 'PENDING_USER_CONFIRMATION'] },
    },
    name: 'unique_active_smart_ca_contract_transaction',
  },
);
