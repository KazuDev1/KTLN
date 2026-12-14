import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

/** One idempotent daily reconciliation checkpoint per loan installment. */
@Schema({ collection: 'overdue_ledger', timestamps: true })
export class OverdueLedger extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('odl'),
    unique: true,
    required: true,
  })
  id!: string;

  @Prop({ required: true, index: true })
  loanId!: string;

  @Prop({ required: true, index: true })
  borrowerId!: string;

  @Prop({ required: true })
  installmentNumber!: number;

  @Prop({ required: true, type: Date })
  asOfDate!: Date;

  @Prop({ required: true, type: Date })
  startDate!: Date;

  @Prop({ required: true, type: Date })
  endDate!: Date;

  @Prop({ required: true })
  overdueDays!: number;

  @Prop({ required: true, default: 0 })
  accrualDays!: number;

  @Prop({ required: true })
  calculationBase!: number;

  @Prop({ required: true })
  originalOverdueBase!: number;

  @Prop({ required: true })
  applicableRate!: number;

  @Prop({ required: true })
  lateInterestRate!: number;

  @Prop({ required: true })
  overduePrincipalInterest!: number;

  @Prop({ required: true })
  lateInterestOnUnpaidInterest!: number;

  @Prop({ default: 0 })
  overduePrincipalInterestExact!: number;

  @Prop({ default: 0 })
  lateInterestOnUnpaidInterestExact!: number;

  /** Cumulative lifetime accrual, independent of how often the job runs. */
  @Prop({ required: true })
  accruedAmount!: number;

  @Prop({ required: true })
  accruedDelta!: number;

  @Prop({ required: true })
  legalCap!: number;

  @Prop({ default: null, type: Number })
  configuredCap!: number | null;

  @Prop({ required: true })
  capped!: boolean;

  @Prop({ default: 0 })
  paidAmount!: number;

  @Prop({ required: true })
  outstandingAmount!: number;

  @Prop({ required: true })
  ruleVersion!: string;

  @Prop({ required: true })
  legalPolicyVersion!: string;

  @Prop({ default: null, type: String })
  tierId!: string | null;

  /** Provider reconciliation is not ready (for example, no configured Fineract charge). */
  @Prop({
    default: 'PROJECTED',
    enum: [
      'PROJECTED',
      'NOT_READY',
      'POSTING',
      'POSTED',
      'PAID',
      'PROVIDER_MANAGED',
    ],
    type: String,
  })
  collectionStatus!:
    | 'PROJECTED'
    | 'NOT_READY'
    | 'POSTING'
    | 'POSTED'
    | 'PAID'
    | 'PROVIDER_MANAGED';

  @Prop({ default: null, type: String })
  reconciliationError!: string | null;

  @Prop({ default: null, type: Date })
  postingAt!: Date | null;

  @Prop({ default: 0 })
  postedAmount!: number;

  @Prop({ default: null, type: String })
  fineractExternalId!: string | null;

  @Prop({ default: null, type: String })
  fineractChargeId!: string | null;
}

export const OverdueLedgerSchema = configureSchema(
  SchemaFactory.createForClass(OverdueLedger),
);
OverdueLedgerSchema.index(
  { loanId: 1, installmentNumber: 1, asOfDate: 1 },
  { unique: true },
);
OverdueLedgerSchema.index({ borrowerId: 1, createdAt: -1 });
