import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import {
  INVESTMENT_FUNDING_STATES,
  INVESTMENT_REFUND_STATES,
  INVESTMENT_STATUSES,
} from '@infra/database/schemas/database.enums';
import type {
  InvestmentFundingState,
  InvestmentRefundState,
  InvestmentStatus,
} from '@infra/database/schemas/database.enums';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import {
  generateCanonicalId,
  generateReferenceCode,
} from '@common/utils/id-generator';
import { REFUND_REASONS, type RefundReason } from './refund-batch.schema';

@Schema({ collection: 'investments', timestamps: true })
export class Investment extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('inv'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({
    default: () => generateReferenceCode('IV'),
    index: true,
    sparse: true,
    type: String,
    unique: true,
  })
  referenceCode!: string | null;

  @Prop({ index: true, required: true })
  investorId!: string;

  @Prop({ index: true, required: true })
  loanId!: string;

  @Prop({ default: null, index: true, type: String })
  borrowerId!: string | null;

  @Prop({ default: null, index: true, type: String })
  sourceSavingsAccountId!: string | null;

  @Prop({
    default: null,
    index: true,
    type: String,
    unique: true,
    sparse: true,
  })
  fundingIdempotencyKey!: string | null;

  @Prop({ default: null, type: String })
  fundingMovementId!: string | null;

  /** Whether the full single-investor commitment can pay the borrower directly. */
  @Prop({
    default: 'CUSTODY',
    enum: ['CUSTODY', 'DIRECT_SINGLE_INVESTOR'],
    type: String,
  })
  fundingPath!: 'CUSTODY' | 'DIRECT_SINGLE_INVESTOR';

  @Prop({ default: null, type: String })
  refundMovementId!: string | null;

  @Prop({
    default: () => Types.Decimal128.fromString('0.00'),
    type: SchemaTypes.Decimal128,
  })
  refundedAmount!: Types.Decimal128;

  /** Principal sold to another investor; history and prior payments remain on this position. */
  @Prop({
    default: () => Types.Decimal128.fromString('0.00'),
    type: SchemaTypes.Decimal128,
  })
  transferredPrincipal!: Types.Decimal128;

  @Prop({ default: null, type: Date })
  ownershipEffectiveAt!: Date | null;

  /** Atomic guard preventing a position from being listed for two exits. */
  @Prop({ default: null, index: true, type: String })
  openExitRequestId!: string | null;

  /** Non-null only for a new buyer position created by an investor transfer. */
  @Prop({ default: null, type: String })
  transferOriginId!: string | null;

  @Prop({ default: null, index: true, type: String })
  transferFromInvestmentId!: string | null;

  @Prop({ default: null, type: Date })
  refundedAt!: Date | null;

  @Prop({ default: null, index: true, type: String })
  refundBatchId!: string | null;

  @Prop({
    default: null,
    enum: REFUND_REASONS,
    type: String,
  })
  refundReason!: RefundReason | null;

  @Prop({ default: 'MANUAL', enum: ['MANUAL', 'AUTO_INVEST'], index: true })
  origin!: 'MANUAL' | 'AUTO_INVEST';

  @Prop({ default: null, index: true, type: String })
  autoInvestConfigId!: string | null;

  @Prop({ default: null, index: true, type: String })
  autoInvestExecutionId!: string | null;

  @Prop({ default: null, index: true, type: String })
  mandateId!: string | null;

  @Prop({ default: 'SMART_OTP', enum: ['SMART_OTP', 'AUTO_INVEST_MANDATE'] })
  authorizationMethod!: 'SMART_OTP' | 'AUTO_INVEST_MANDATE';

  /** Authorization to fund custody, distinct from signing the final agreement. */
  @Prop({ default: null, type: Date })
  fundingAuthorizedAt?: Date | null;

  @Prop({ default: null, type: String, select: false })
  fundingVerificationReference?: string | null;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  amount!: Types.Decimal128;

  @Prop({
    default: () => Types.Decimal128.fromString('0.00'),
    type: SchemaTypes.Decimal128,
  })
  principalReturned!: Types.Decimal128;

  @Prop({
    default: () => Types.Decimal128.fromString('0.00'),
    type: SchemaTypes.Decimal128,
  })
  interestReceived!: Types.Decimal128;

  @Prop({ default: '0', type: SchemaTypes.Decimal128 })
  earlySettlementCompensationReceived!: Types.Decimal128;

  @Prop({ type: [String], default: [] })
  earlySettlementAppliedKeys!: string[];

  @Prop({
    default: () => Types.Decimal128.fromString('0.00'),
    type: SchemaTypes.Decimal128,
  })
  totalReceived!: Types.Decimal128;

  @Prop({
    default: 'CONFIRMED',
    enum: INVESTMENT_STATUSES,
    index: true,
    type: String,
  })
  status!: InvestmentStatus;

  @Prop({
    default: 'CONFIRMED',
    enum: INVESTMENT_FUNDING_STATES,
    index: true,
    type: String,
  })
  fundingState!: InvestmentFundingState;

  @Prop({
    default: 'NONE',
    enum: INVESTMENT_REFUND_STATES,
    index: true,
    type: String,
  })
  refundState!: InvestmentRefundState;

  @Prop({ default: null, type: String })
  blockchainTxId!: string | null;

  @Prop({ default: null, type: String })
  /** Legacy compatibility alias; InvestorAcceptance is the acceptance source of truth. */
  signatureMethod?: string | null;

  @Prop({ default: null, type: Date })
  /** Legacy compatibility alias; use InvestorAcceptance.acceptedAt for acceptance evidence. */
  signedAt?: Date | null;

  /** Canonical per-investment acceptance evidence link. */
  @Prop({ default: null, index: true, type: String })
  investorAcceptanceId!: string | null;

  @Prop({ default: null, type: Date })
  acceptedAt!: Date | null;

  @Prop({ default: null, type: String })
  loanOfferId!: string | null;

  @Prop({ default: null, type: Number })
  loanOfferVersion!: number | null;

  @Prop({ default: null, type: String })
  loanOfferHash!: string | null;

  @Prop({ default: 'ACTIVE', type: String })
  contractStatus?: string | null;
}
export const InvestmentSchema = configureSchema(
  SchemaFactory.createForClass(Investment),
);
InvestmentSchema.index({ investorId: 1, status: 1, createdAt: -1 });
InvestmentSchema.index(
  { transferOriginId: 1 },
  {
    name: 'unique_buyer_transfer_origin',
    unique: true,
    partialFilterExpression: { transferOriginId: { $type: 'string' } },
  },
);
