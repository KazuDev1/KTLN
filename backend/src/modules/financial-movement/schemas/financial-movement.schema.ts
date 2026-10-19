import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { generateCanonicalId } from '@common/utils/id-generator';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

export const FINANCIAL_MOVEMENT_TYPES = [
  'INVESTMENT_FUNDING',
  'BORROWER_DISBURSEMENT',
  'INVESTMENT_REFUND',
  'BORROWER_REPAYMENT',
  'INVESTOR_RETURN',
  'INVESTMENT_TRANSFER_PAYMENT',
  'INVESTMENT_TRANSFER_PAYOUT',
  'PLATFORM_FEE_COLLECTION',
  'EARLY_SETTLEMENT_FEE',
  'INVESTOR_REQUEST_PLATFORM_FEE',
  'INVESTOR_REQUEST_PLATFORM_FEE_BORROWER_REFUND',
] as const;
export type FinancialMovementType = (typeof FINANCIAL_MOVEMENT_TYPES)[number];

export const FINANCIAL_MOVEMENT_STATUSES = [
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'COMPENSATION_REQUIRED',
  'REFUNDED',
] as const;
export type FinancialMovementStatus =
  (typeof FINANCIAL_MOVEMENT_STATUSES)[number];

@Schema({ collection: 'financial_movements', timestamps: true })
export class FinancialMovement extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('movement'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({
    enum: FINANCIAL_MOVEMENT_TYPES,
    index: true,
    required: true,
    type: String,
  })
  type!: FinancialMovementType;

  @Prop({ default: null, index: true, type: String })
  investmentId!: string | null;

  @Prop({ index: true, required: true, type: String })
  loanId!: string;

  @Prop({ default: null, index: true, type: String })
  fromUserId!: string | null;

  @Prop({ default: null, index: true, type: String })
  toUserId!: string | null;

  @Prop({ required: true, type: String })
  fromSavingsAccountId!: string;

  @Prop({ required: true, type: String })
  toSavingsAccountId!: string;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  amount!: Types.Decimal128;

  @Prop({ required: true, type: String })
  currency!: string;

  @Prop({ required: true, type: String, unique: true })
  idempotencyKey!: string;

  @Prop({
    enum: FINANCIAL_MOVEMENT_STATUSES,
    index: true,
    required: true,
    type: String,
  })
  status!: FinancialMovementStatus;

  @Prop({ default: null, type: String })
  providerReference!: string | null;

  @Prop({ default: null, type: String })
  fineractTransactionId!: string | null;

  @Prop({ default: null, index: true, type: String })
  providerExternalReference!: string | null;

  @Prop({ default: null, type: String })
  errorCode!: string | null;

  @Prop({ default: null, type: String })
  errorMessageSafe!: string | null;

  @Prop({ default: null, type: Date })
  lastAttemptAt!: Date | null;

  @Prop({ default: null, type: Date })
  completedAt!: Date | null;
}

export const FinancialMovementSchema = configureSchema(
  SchemaFactory.createForClass(FinancialMovement),
);

FinancialMovementSchema.index({ loanId: 1, type: 1, status: 1, createdAt: -1 });
FinancialMovementSchema.index({ investmentId: 1, type: 1 }, { sparse: true });
