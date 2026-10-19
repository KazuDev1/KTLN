import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { generateCanonicalId } from '@common/utils/id-generator';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

@Schema({ collection: 'credit_score_history', timestamps: true })
export class CreditScoreHistory extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('csh'),
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true })
  borrowerId!: string;

  @Prop({ index: true, required: true })
  loanId!: string;

  @Prop({ default: null, type: String })
  installmentId!: string | null;

  @Prop({ required: true })
  tierId!: string;

  @Prop({ required: true, type: String })
  reason!: 'OVERDUE_TIER_CROSSED';

  @Prop({ required: true, type: Number })
  previousScore!: number;

  /** Actual change after applying the P2P score floor. */
  @Prop({ required: true, type: Number })
  delta!: number;

  /** Tier-configured change, which may exceed the remaining score range. */
  @Prop({ required: true, type: Number })
  requestedDelta!: number;

  @Prop({ required: true, type: Number })
  newScore!: number;

  @Prop({ default: null, type: String })
  ruleVersion!: string | null;

  @Prop({ required: true, type: Date })
  appliedAt!: Date;
}

export const CreditScoreHistorySchema = configureSchema(
  SchemaFactory.createForClass(CreditScoreHistory),
);

// One loan crosses each severity threshold only once, even when several
// installments are overdue or multiple workers reconcile the same loan.
CreditScoreHistorySchema.index(
  { loanId: 1, tierId: 1 },
  { name: 'credit_score_history_loan_tier_unique', unique: true },
);
