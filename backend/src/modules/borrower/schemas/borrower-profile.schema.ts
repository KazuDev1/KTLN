import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { EMPLOYMENT_STATUSES } from '@infra/database/schemas/database.enums';
import type { EmploymentStatus } from '@infra/database/schemas/database.enums';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { DEFAULT_P2P_CREDIT_SCORE } from '@modules/credit-score/policies/credit-score.policy';

@Schema({ collection: 'borrower_profiles', timestamps: true })
export class BorrowerProfile extends PublicDocument {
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

  @Prop({ default: DEFAULT_P2P_CREDIT_SCORE, type: Number })
  creditScore!: number;

  @Prop({ default: null, type: Date })
  creditScoreUpdatedAt!: Date | null;

  @Prop({ default: null, type: Number })
  debtGroup!: number | null;
}
export const BorrowerProfileSchema = configureSchema(
  SchemaFactory.createForClass(BorrowerProfile),
);
