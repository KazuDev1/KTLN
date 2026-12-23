import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  CONTRACT_STATUSES,
  CONTRACT_TYPES,
} from '@infra/database/schemas/database.enums';
import type {
  ContractStatus,
  ContractType,
} from '@infra/database/schemas/database.enums';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import {
  generateCanonicalId,
  generateReferenceCode,
} from '@common/utils/id-generator';

export type SigningParty = {
  id: string;
  userId: string;
  displayName: string;
  role: 'INVESTOR' | 'BORROWER';
  amount: number;
  investmentIds: string[];
  status: 'PENDING' | 'SIGNED' | 'SIGNING' | 'DECLINED' | 'EXPIRED';
  proof?: import('./contract-signature.schema').ContractSignature;
  signedAt?: Date;
  declinedAt?: Date;
  signatureMethod?: 'SMART_CA' | 'HANDWRITTEN';
};
@Schema({ collection: 'contracts', timestamps: true })
export class Contract extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('ctr'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({
    default: () => generateReferenceCode('HD'),
    index: true,
    sparse: true,
    type: String,
    unique: true,
  })
  referenceCode!: string | null;

  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ default: null, type: String })
  loanId!: string | null;

  @Prop({ default: null, index: true, type: String })
  investmentId!: string | null;

  @Prop({ enum: CONTRACT_TYPES, required: true, type: String })
  type!: ContractType;

  /** Keeps pre-submit application consent distinct from the legacy funded contract. */
  @Prop({
    default: 'FUNDED',
    enum: ['APPLICATION', 'FUNDED'],
    index: true,
    type: String,
  })
  scope!: 'APPLICATION' | 'FUNDED';

  @Prop({ default: 1, min: 1, type: Number })
  version!: number;

  @Prop({ type: Object, default: {} })
  termsSnapshot!: Record<string, any>;

  @Prop({ type: Object, default: {} })
  identitySnapshot!: Record<string, any>;

  @Prop({ default: 'PENDING', enum: CONTRACT_STATUSES, type: String })
  status!: ContractStatus;

  @Prop({ required: true })
  documentHash!: string;

  /** SHA-256 of the stable material inputs, used to decide whether a new version is needed. */
  @Prop({ default: null, type: String })
  materialHash!: string | null;

  @Prop({ default: null, type: String })
  documentObjectKey!: string | null;

  @Prop({ default: null, type: String })
  documentMimeType!: string | null;

  @Prop({ default: null, type: Number })
  documentSizeBytes!: number | null;

  @Prop({ default: null, type: Date })
  generatedAt!: Date | null;

  @Prop({ default: null, type: String })
  previewFingerprint!: string | null;

  @Prop({ default: null, type: String })
  signatureMethod!: 'HANDWRITTEN' | 'SMART_CA' | null;

  /** Private MinIO reference for a borrower-provided handwritten signature artifact. */
  @Prop({ default: null, type: String })
  signatureObjectKey!: string | null;

  /** SHA-256 of the stored handwritten signature artifact. */
  @Prop({ default: null, type: String })
  signatureHash!: string | null;

  /** Immutable contract evidence captured at the moment of signing. */
  @Prop({ default: null, type: Number })
  signedContractVersion!: number | null;

  @Prop({ default: null, type: String })
  signedContractHash!: string | null;

  /** SmartCA provider transaction reference; no provider secret is stored. */
  @Prop({ default: null, type: String })
  smartCaTransactionId!: string | null;

  @Prop({ default: null, type: String })
  smartCaProviderTransactionId!: string | null;

  @Prop({ default: null, type: String })
  smartCaCertificateStatus!: 'NOT_AVAILABLE_IN_MOCK' | 'PROVIDER_ISSUED' | null;

  @Prop({ default: null, type: String })
  signedByUserId!: string | null;

  @Prop({ default: null, type: String })
  blockchainTxId!: string | null;

  @Prop({ default: null, type: Date })
  signedAt!: Date | null;

  /** Final agreement references the original borrower offer signature. */
  @Prop({ default: null, type: Object })
  borrowerAcceptance!: {
    signatureId: string;
    sourceDocumentId: string;
    sourceDocumentVersion: number;
    sourceDocumentHash: string;
    signedAt: Date;
    verificationMethod: string | null;
    verificationReference: string | null;
    signatureMethod?: 'HANDWRITTEN' | 'SMART_CA' | null;
    signatureHash?: string | null;
    signatureObjectKey?: string | null;
  } | null;

  /** Acceptance ids are immutable membership of the final lender snapshot. */
  @Prop({ default: [], type: [String] })
  investorAcceptanceIds!: string[];

  /** Denormalized immutable display snapshot; acceptance records remain canonical. */
  @Prop({ default: [], type: [Object] })
  investorAcceptancesSnapshot!: Array<{
    acceptanceId: string;
    investmentId: string;
    investorId: string;
    displayName: string;
    amount: number;
    currency: string;
    acceptedAt: Date;
    verificationMethod: string;
    verificationReference: string | null;
    signatureMethod?: 'HANDWRITTEN' | 'SMART_CA' | null;
    signatureHash?: string | null;
    signatureObjectKey?: string | null;
  }>;

  @Prop({ default: null, type: Date })
  finalizedAt!: Date | null;
  @Prop({ type: Number, default: 1 }) flowVersion!: number;
  @Prop({ type: String, default: null }) signingStatus!:
    'PENDING' | 'SIGNED' | 'DECLINED' | 'EXPIRED' | null;
  @Prop({ type: Date }) deadlineAt!: Date;
  @Prop({ type: Date }) cancelledAt?: Date;
  @Prop({ type: [Number] }) reminderHours!: number[];
  @Prop({ type: [Object], default: undefined }) signers!: SigningParty[];
  @Prop({ type: Object })
  signingDocument?: import('../loan-application-document-data').LoanApplicationDocumentData;
  @Prop({ type: String }) receiptObjectKey?: string;
  @Prop({ type: String }) receiptHash?: string;
  @Prop({ type: Date }) notifiedAt?: Date;
  @Prop({ type: Date }) settlingAt?: Date;
  @Prop({ type: Date }) settledAt?: Date;
}
export const ContractSchema = configureSchema(
  SchemaFactory.createForClass(Contract),
);
ContractSchema.index({ userId: 1, type: 1, createdAt: -1 });
ContractSchema.index(
  { loanId: 1, scope: 1, version: 1 },
  {
    unique: true,
    partialFilterExpression: {
      loanId: { $type: 'string' },
      scope: { $type: 'string' },
      version: { $type: 'number' },
    },
  },
);
ContractSchema.index({ loanId: 1, scope: 1, version: -1 });

ContractSchema.index({ flowVersion: 1, signingStatus: 1, deadlineAt: 1 });
ContractSchema.index({ 'signers.userId': 1, generatedAt: -1 });
