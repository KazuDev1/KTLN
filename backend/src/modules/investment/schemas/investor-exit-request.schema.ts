import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

export const INVESTOR_EXIT_STATUSES = [
  'REQUESTED',
  'LISTED',
  'MATCHED',
  'PAYMENT_PENDING',
  'TRANSFER_PENDING',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
  'FAILED',
] as const;
export type InvestorExitStatus = (typeof INVESTOR_EXIT_STATUSES)[number];

@Schema({ collection: 'investor_exit_requests', timestamps: true })
export class InvestorExitRequest extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('exit'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true, type: String })
  loanId!: string;

  @Prop({ required: true, type: String })
  investmentId!: string;

  @Prop({ index: true, required: true, type: String })
  sellerInvestorId!: string;

  @Prop({ default: null, index: true, type: String })
  buyerInvestorId!: string | null;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  requestedPrincipal!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  eligiblePrincipal!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  transferPrice!: Types.Decimal128;

  @Prop({ default: 'VND', required: true, type: String })
  currency!: string;

  @Prop({ default: 0, type: Number })
  loanVersion!: number;

  @Prop({ default: 0, type: Number })
  investmentVersion!: number;

  @Prop({ default: null, type: Number })
  repaymentVersion!: number | null;

  @Prop({
    default: 'LISTED',
    enum: INVESTOR_EXIT_STATUSES,
    index: true,
    type: String,
  })
  status!: InvestorExitStatus;

  @Prop({ default: () => new Date(), type: Date })
  requestedAt!: Date;

  @Prop({ default: null, type: Date })
  listedAt!: Date | null;

  @Prop({ default: null, type: Date })
  matchedAt!: Date | null;

  @Prop({ default: null, type: Date })
  paymentStartedAt!: Date | null;

  @Prop({ default: null, type: Date })
  completedAt!: Date | null;

  @Prop({ default: null, type: Date })
  cancelledAt!: Date | null;

  @Prop({ default: null, type: Date })
  expiredAt!: Date | null;

  @Prop({ default: null, type: Date })
  expiresAt!: Date | null;

  @Prop({ default: null, index: true, type: String })
  transferId!: string | null;

  @Prop({ default: null, type: String })
  failureCode!: string | null;

  @Prop({ default: null, type: String })
  failureReason!: string | null;

  @Prop({ default: null, type: SchemaTypes.Mixed })
  sellerAcceptance!: Record<string, unknown> | null;

  @Prop({ default: null, type: SchemaTypes.Mixed })
  buyerAcceptance!: Record<string, unknown> | null;
}

export const InvestorExitRequestSchema = configureSchema(
  SchemaFactory.createForClass(InvestorExitRequest),
);
InvestorExitRequestSchema.index({ status: 1, listedAt: -1, expiresAt: 1 });
InvestorExitRequestSchema.index({ sellerInvestorId: 1, createdAt: -1 });
InvestorExitRequestSchema.index(
  { investmentId: 1 },
  {
    name: 'unique_active_exit_per_investment',
    unique: true,
    partialFilterExpression: {
      status: {
        $in: [
          'REQUESTED',
          'LISTED',
          'MATCHED',
          'PAYMENT_PENDING',
          'TRANSFER_PENDING',
        ],
      },
    },
  },
);
