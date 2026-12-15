import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

export const INVESTMENT_TRANSFER_STATUSES = [
  'PAYMENT_PENDING',
  'TRANSFER_PENDING',
  'COMPLETED',
  'FAILED',
] as const;
export type InvestmentTransferStatus =
  (typeof INVESTMENT_TRANSFER_STATUSES)[number];

/** Immutable transfer terms plus a recoverable settlement status. */
@Schema({ collection: 'investment_transfers', timestamps: true })
export class InvestmentTransfer extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('xfer'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true, type: String, unique: true })
  exitRequestId!: string;

  @Prop({ index: true, required: true, type: String })
  loanId!: string;

  @Prop({ index: true, required: true, type: String })
  investmentId!: string;

  @Prop({ index: true, required: true, type: String })
  fromInvestorId!: string;

  @Prop({ index: true, required: true, type: String })
  toInvestorId!: string;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  principalTransferred!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  transferPrice!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  sellerOutstandingBefore!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  sellerOutstandingAfter!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  buyerOutstandingBefore!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  buyerOutstandingAfter!: Types.Decimal128;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  sellerAccruedInterestCutoff!: Types.Decimal128 | null;

  @Prop({ default: 'VND', required: true, type: String })
  currency!: string;

  @Prop({ default: null, type: Date })
  effectiveAt!: Date | null;

  @Prop({ default: 'WAIVED_TO_BUYER', type: String })
  accruedInterestHandling!: string;

  @Prop({ required: true, type: SchemaTypes.Mixed })
  sellerAcceptance!: Record<string, unknown>;

  @Prop({ required: true, type: SchemaTypes.Mixed })
  buyerAcceptance!: Record<string, unknown>;

  @Prop({ default: null, index: true, type: String })
  paymentMovementId!: string | null;

  @Prop({ default: null, index: true, type: String })
  payoutMovementId!: string | null;

  @Prop({ default: null, type: String })
  providerReference!: string | null;

  @Prop({ required: true, type: String, unique: true })
  idempotencyKey!: string;

  @Prop({
    default: 'PAYMENT_PENDING',
    enum: INVESTMENT_TRANSFER_STATUSES,
    index: true,
    type: String,
  })
  status!: InvestmentTransferStatus;

  @Prop({ default: null, type: String })
  failureCode!: string | null;

  @Prop({ default: null, type: Date })
  completedAt!: Date | null;

  @Prop({ default: null, index: true, type: String })
  buyerInvestmentId!: string | null;

  @Prop({ default: null, type: SchemaTypes.Mixed })
  agreementSnapshot!: Record<string, unknown> | null;

  @Prop({ required: true, type: String })
  buyerSavingsAccountId!: string;

  @Prop({ required: true, type: String })
  sellerSavingsAccountId!: string;
}

export const InvestmentTransferSchema = configureSchema(
  SchemaFactory.createForClass(InvestmentTransfer),
);
InvestmentTransferSchema.index({ loanId: 1, createdAt: -1 });
InvestmentTransferSchema.index({ fromInvestorId: 1, createdAt: -1 });
InvestmentTransferSchema.index({ toInvestorId: 1, createdAt: -1 });
