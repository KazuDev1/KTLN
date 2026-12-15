import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { generateCanonicalId } from '@common/utils/id-generator';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

export const REFUND_ITEM_STATUSES = [
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'RECONCILIATION_REQUIRED',
] as const;

@Schema({ collection: 'refund_items', timestamps: true })
export class RefundItem extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('rfi'),
    required: true,
    unique: true,
    index: true,
  })
  id!: string;

  @Prop({ required: true, index: true, type: String }) batchId!: string;
  @Prop({ required: true, index: true, type: String }) loanId!: string;
  @Prop({ required: true, index: true, type: String }) investmentId!: string;
  @Prop({ required: true, index: true, type: String }) investorId!: string;
  @Prop({ required: true, type: String }) sourceAccountId!: string;
  @Prop({ default: null, type: String }) destinationAccountId!: string | null;
  @Prop({ default: null, type: String }) preferredDestinationAccountId!:
    string | null;
  @Prop({ default: 'VND', required: true, type: String }) currency!: string;
  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  amount!: Types.Decimal128;

  @Prop({
    default: 'PENDING',
    enum: REFUND_ITEM_STATUSES,
    index: true,
    type: String,
  })
  status!: (typeof REFUND_ITEM_STATUSES)[number];

  @Prop({ default: null, type: String }) movementId!: string | null;
  @Prop({ required: true, unique: true, type: String })
  externalReference!: string;
  @Prop({ default: null, type: String }) errorCode!: string | null;
  @Prop({ default: null, type: String }) errorMessage!: string | null;
  @Prop({ default: 0, type: Number }) retryCount!: number;
  @Prop({ default: null, type: Date }) completedAt!: Date | null;
}

export const RefundItemSchema = configureSchema(
  SchemaFactory.createForClass(RefundItem),
);
RefundItemSchema.index({ batchId: 1, investmentId: 1 }, { unique: true });
RefundItemSchema.index({ batchId: 1, status: 1, updatedAt: 1 });
