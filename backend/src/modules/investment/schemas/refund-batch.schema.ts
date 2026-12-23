import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { generateCanonicalId } from '@common/utils/id-generator';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

export const REFUND_REASONS = [
  'FUNDING_EXPIRED',
  'ADMIN_CANCELLED',
  'SYSTEM_CANCELLED',
  'SIGNING_DECLINED',
  'SIGNING_EXPIRED',
] as const;
export type RefundReason = (typeof REFUND_REASONS)[number];
export const REFUND_BATCH_STATUSES = [
  'PENDING',
  'PROCESSING',
  'PARTIALLY_FAILED',
  'RECONCILIATION_REQUIRED',
  'COMPLETED',
] as const;

@Schema({ collection: 'refund_batches', timestamps: true })
export class RefundBatch extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('rfb'),
    required: true,
    unique: true,
    index: true,
  })
  id!: string;

  @Prop({ required: true, index: true, type: String })
  loanId!: string;

  @Prop({ enum: REFUND_REASONS, required: true, type: String })
  reason!: RefundReason;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  totalAmount!: Types.Decimal128;

  @Prop({
    default: () => Types.Decimal128.fromString('0'),
    type: SchemaTypes.Decimal128,
  })
  refundedAmount!: Types.Decimal128;

  @Prop({
    default: () => Types.Decimal128.fromString('0'),
    type: SchemaTypes.Decimal128,
  })
  failedAmount!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  pendingAmount!: Types.Decimal128;

  @Prop({ default: 0, type: Number }) totalItems!: number;
  @Prop({ default: 0, type: Number }) completedItems!: number;
  @Prop({ default: 0, type: Number }) failedItems!: number;

  @Prop({
    default: 'PENDING',
    enum: REFUND_BATCH_STATUSES,
    index: true,
    type: String,
  })
  status!: (typeof REFUND_BATCH_STATUSES)[number];

  @Prop({ default: null, type: Date }) startedAt!: Date | null;
  @Prop({ default: null, type: Date }) completedAt!: Date | null;
}

export const RefundBatchSchema = configureSchema(
  SchemaFactory.createForClass(RefundBatch),
);
RefundBatchSchema.index({ loanId: 1, reason: 1 }, { unique: true });
RefundBatchSchema.index({ status: 1, updatedAt: 1 });
