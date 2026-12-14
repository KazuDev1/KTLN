import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { EMPLOYMENT_STATUSES } from '@infra/database/schemas/database.enums';
import type { EmploymentStatus } from '@infra/database/schemas/database.enums';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';
import { DEFAULT_P2P_CREDIT_SCORE } from '@modules/credit-score/policies/credit-score.policy';
import {
  AI_HOME_OWNERSHIP_VALUES,
  type AiHomeOwnership,
} from '../borrower-risk-profile.constants';

@Schema({ collection: 'borrower_profiles', timestamps: true })
export class BorrowerProfile extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('bor'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ required: true, unique: true })
  userId!: string;

  @Prop({ default: null, type: String })
  identityCardNumber!: string | null;

  @Prop({
    default: null,
    enum: [...EMPLOYMENT_STATUSES, null],
    type: String,
  })
  employmentStatus!: EmploymentStatus | null;

  @Prop({ default: null, type: String })
  employerName!: string | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  monthlyIncome!: Types.Decimal128 | null;

  /** Recorded inputs used only by the per-Loan AI risk model. */
  @Prop({
    default: null,
    enum: [...AI_HOME_OWNERSHIP_VALUES, null],
    type: String,
  })
  homeOwnership!: AiHomeOwnership | null;

  @Prop({ default: null, min: 0, max: 60, type: Number })
  employmentLengthYears!: number | null;

  /** @deprecated Legacy storage only; never used as an AI risk input. */
  @Prop({ default: null, type: Boolean })
  hasPriorDefault!: boolean | null;

  /** @deprecated Legacy storage only; never used as an AI risk input. */
  @Prop({ default: null, min: 0, max: 100, type: Number })
  creditHistoryLengthYears!: number | null;

  @Prop({ default: DEFAULT_P2P_CREDIT_SCORE, type: Number })
  creditScore!: number;

  @Prop({ default: null, type: Date })
  creditScoreUpdatedAt!: Date | null;

  @Prop({ default: null, type: Number })
  debtGroup!: number | null;

  @Prop({ default: false, type: Boolean })
  debtGroupVerificationPending!: boolean;
}
export const BorrowerProfileSchema = configureSchema(
  SchemaFactory.createForClass(BorrowerProfile),
);
BorrowerProfileSchema.index(
  { debtGroupVerificationPending: 1, userId: 1 },
  { partialFilterExpression: { debtGroupVerificationPending: true } },
);
