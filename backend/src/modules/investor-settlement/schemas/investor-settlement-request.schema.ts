import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes } from 'mongoose';
import { generateCanonicalId } from '@common/utils/id-generator';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

export const INVESTOR_SETTLEMENT_STATES = [
  'INVESTOR_VOTING',
  'WAITING_BORROWER',
  'BORROWER_ACCEPTED',
  'BORROWER_REJECTED',
  'SETTLING',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
  'REJECTED_BY_INVESTORS',
  'FAILED',
  'STALE_REQUIRES_REVIEW',
  'RECONCILIATION_REQUIRED',
] as const;

@Schema({ collection: 'investor_settlement_requests', timestamps: true })
export class InvestorSettlementRequest extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('isr'),
    required: true,
    unique: true,
    index: true,
  })
  id!: string;

  @Prop({ required: true, index: true, type: String })
  loanId!: string;

  @Prop({ required: true, index: true, type: String })
  borrowerId!: string;

  @Prop({ required: true, index: true, type: String })
  initiatorInvestorId!: string;

  @Prop({ required: true, index: true, type: String })
  initiatingInvestmentId!: string;

  @Prop({
    default: 'INVESTOR_REQUEST',
    enum: ['INVESTOR_REQUEST'],
    required: true,
    type: String,
  })
  settlementInitiator!: 'INVESTOR_REQUEST';

  @Prop({
    enum: INVESTOR_SETTLEMENT_STATES,
    index: true,
    required: true,
    type: String,
  })
  status!: (typeof INVESTOR_SETTLEMENT_STATES)[number];

  @Prop({ required: true, type: Date })
  expiresAt!: Date;

  @Prop({ default: null, type: SchemaTypes.Mixed })
  timeWindowSnapshot!: Record<string, unknown> | null;

  /** Immutable current-position snapshot, stored as cents strings for exact comparisons. */
  @Prop({ default: [], type: [SchemaTypes.Mixed] })
  ownershipSnapshot!: Array<Record<string, unknown>>;

  /** One explicit decision per unique eligible investor. */
  @Prop({ default: [], type: [SchemaTypes.Mixed] })
  voters!: Array<Record<string, unknown>>;

  @Prop({ default: 0, min: 0, type: Number })
  platformFeeTotal!: number;

  @Prop({ default: [], type: [SchemaTypes.Mixed] })
  platformFeeAllocations!: Array<Record<string, unknown>>;

  @Prop({ default: null, type: SchemaTypes.Mixed })
  previewSnapshot!: Record<string, unknown> | null;

  @Prop({ default: null, type: SchemaTypes.Mixed })
  quoteSnapshot!: Record<string, unknown> | null;

  /** Internal signed token, never returned by list/detail serializers. */
  @Prop({ default: null, select: false, type: String })
  quoteToken!: string | null;

  @Prop({ default: null, type: String })
  quoteHash!: string | null;

  @Prop({ default: null, type: SchemaTypes.Mixed })
  borrowerDecision!: Record<string, unknown> | null;

  @Prop({ default: null, type: SchemaTypes.Mixed })
  agreementEvidence!: any;

  @Prop({ default: null, index: true, type: String })
  paymentId!: string | null;

  @Prop({ default: null, type: String })
  failureCode!: string | null;

  @Prop({ default: null, type: String })
  failureMessageSafe!: string | null;

  @Prop({ default: null, type: Date })
  completedAt!: Date | null;
}

export const InvestorSettlementRequestSchema = configureSchema(
  SchemaFactory.createForClass(InvestorSettlementRequest),
);
InvestorSettlementRequestSchema.index({ loanId: 1, createdAt: -1 });
InvestorSettlementRequestSchema.index({
  initiatorInvestorId: 1,
  createdAt: -1,
});
InvestorSettlementRequestSchema.index({
  borrowerId: 1,
  status: 1,
  createdAt: -1,
});
