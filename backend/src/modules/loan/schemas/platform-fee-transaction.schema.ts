import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { generateCanonicalId } from '@common/utils/id-generator';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

export const PLATFORM_FEE_TRANSACTION_STATUSES = [
  'PENDING',
  'POSTED',
  'FAILED',
  'RECONCILIATION_REQUIRED',
] as const;

@Schema({ collection: 'platform_fee_transactions', timestamps: true })
export class PlatformFeeTransaction extends PublicDocument {
  // Canonical id prefixes are limited to eight characters. The old
  // "platformfee" prefix made every new settlement document fail validation.
  @Prop({
    default: () => generateCanonicalId('plfee'),
    required: true,
    unique: true,
    index: true,
  })
  id!: string;

  @Prop({ required: true, unique: true, index: true, type: String })
  loanId!: string;

  @Prop({ required: true, index: true, type: String })
  borrowerId!: string;

  @Prop({ default: null, type: String })
  fineractLoanId!: string | null;

  @Prop({ default: null, type: String })
  fineractChargeId!: string | null;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  grossPrincipal!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  feeAmount!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  netDisbursement!: Types.Decimal128;

  @Prop({ required: true, type: String })
  platformAccountId!: string;

  @Prop({ default: null, type: String })
  externalTransactionId!: string | null;

  @Prop({
    enum: PLATFORM_FEE_TRANSACTION_STATUSES,
    default: 'PENDING',
    index: true,
    required: true,
    type: String,
  })
  status!: (typeof PLATFORM_FEE_TRANSACTION_STATUSES)[number];

  @Prop({ default: null, type: Date })
  postedAt!: Date | null;

  @Prop({ required: true, unique: true, type: String })
  idempotencyKey!: string;

  @Prop({ default: null, type: String })
  borrowerMovementIdempotencyKey!: string | null;

  @Prop({ default: null, type: String })
  lastFailureCode!: string | null;
}

export const PlatformFeeTransactionSchema = configureSchema(
  SchemaFactory.createForClass(PlatformFeeTransaction),
);
