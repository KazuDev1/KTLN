import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import {
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
} from '@infra/database/schemas/database.enums';
import type {
  PaymentStatus,
  PaymentType,
} from '@infra/database/schemas/database.enums';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import {
  generateCanonicalId,
  generateReferenceCode,
} from '@common/utils/id-generator';

@Schema({ collection: 'payments', timestamps: true })
export class Payment extends PublicDocument {
  @Prop({ type: String, default: null })
  payoffQuoteId!: string | null;

  @Prop({ type: SchemaTypes.Mixed, default: null })
  payoffSnapshot!: Record<string, any> | null;

  @Prop({ type: SchemaTypes.Decimal128, default: '0' })
  earlySettlementFeeAmount!: Types.Decimal128;

  @Prop({ type: SchemaTypes.Mixed, default: null })
  settlementAllocations!:
    | {
        investmentId: string;
        principal: string;
        interest: string;
        compensation: string;
        beneficiaryInvestorId?: string;
        beneficiarySavingsAccountId?: string;
        allocationVersion?: number;
        createdAt?: string;
      }[]
    | null;

  @Prop({ type: Date, default: null })
  providerSubmissionStartedAt!: Date | null;

  @Prop({ type: SchemaTypes.Mixed, default: null })
  providerSettlementEvidence!: Record<string, unknown> | null;

  @Prop({ type: Boolean, default: false })
  repaymentRefunded!: boolean;
  @Prop({
    default: () => generateCanonicalId('pay'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({
    default: () => generateReferenceCode('TX'),
    index: true,
    sparse: true,
    type: String,
    unique: true,
  })
  referenceCode!: string | null;

  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ default: null, index: true, type: String })
  loanId!: string | null;

  @Prop({ default: null, type: String })
  investmentId!: string | null;

  @Prop({ default: null, index: true, type: String })
  borrowerRepaymentId!: string | null;

  @Prop({ default: null, index: true, type: String })
  fineractRepaymentTransactionId!: string | null;

  @Prop({ default: null, type: String })
  sourceSavingsAccountId!: string | null;

  @Prop({ default: null, type: String })
  sourceSettlementAccountId!: string | null;

  @Prop({ default: null, type: String })
  destinationInvestorSavingsAccountId!: string | null;

  @Prop({ default: null, type: String })
  providerTransactionId!: string | null;

  @Prop({
    default: null,
    index: true,
    type: String,
    unique: true,
    sparse: true,
  })
  idempotencyKey!: string | null;

  // Preserves the client intent separately from the scoped provider reference.
  // A globally unique client key lets us reject a retry whose money metadata
  // differs instead of accidentally replaying it against another repayment.
  // Internal investor payouts have no client intent. A sparse unique index
  // requires this field to be absent, rather than defaulting it to null.
  @Prop({ index: true, type: String, unique: true, sparse: true })
  clientIdempotencyKey!: string | null;

  @Prop({ default: null, type: String })
  financialMovementId!: string | null;

  /** Official Fineract schedule period paid by a borrower repayment. */
  @Prop({ default: null, index: true, type: Number })
  installmentNumber!: number | null;

  @Prop({
    default: 'INSTALLMENT',
    enum: ['INSTALLMENT', 'FULL_PAYOFF'],
    type: String,
  })
  repaymentMode!: 'INSTALLMENT' | 'FULL_PAYOFF';

  @Prop({ default: null, type: String })
  payoffTransactionDate!: string | null;

  @Prop({ enum: PAYMENT_TYPES, required: true, type: String })
  type!: PaymentType;

  @Prop({
    default: 'PENDING',
    enum: PAYMENT_STATUSES,
    index: true,
    type: String,
  })
  status!: PaymentStatus;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  amount!: Types.Decimal128;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  principalAmount!: Types.Decimal128 | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  interestAmount!: Types.Decimal128 | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  /** @deprecated Provider penalty bucket, not necessarily a contract violation.
   * Keep persisted records unchanged; expose chargeBreakdown at the API boundary. */
  penaltyAmount!: Types.Decimal128 | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  feeAmount!: Types.Decimal128 | null;

  @Prop({ type: String })
  externalReference!: string | null;

  @Prop({ default: null, type: String })
  blockchainTxId!: string | null;

  @Prop({ default: null, type: Date })
  dueAt!: Date | null;

  @Prop({ default: null, type: Date })
  completedAt!: Date | null;

  @Prop({ default: null, index: true, type: String })
  allocationStatus!: string | null;

  @Prop({ default: null, type: Date })
  allocationCompletedAt!: Date | null;
}
export const PaymentSchema = configureSchema(
  SchemaFactory.createForClass(Payment),
);
PaymentSchema.index({ userId: 1, status: 1, createdAt: -1 });
PaymentSchema.index(
  { payoffQuoteId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      payoffQuoteId: { $type: 'string' },
      type: 'REPAYMENT',
    },
  },
);
PaymentSchema.index({ loanId: 1, dueAt: 1 });
PaymentSchema.index(
  { externalReference: 1 },
  {
    partialFilterExpression: { externalReference: { $type: 'string' } },
    unique: true,
  },
);
