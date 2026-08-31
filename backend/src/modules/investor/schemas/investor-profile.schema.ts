import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  RISK_TOLERANCES,
  INVESTMENT_TIERS,
} from '@infra/database/schemas/database.enums';
import type {
  RiskTolerance,
  InvestmentTier,
} from '@infra/database/schemas/database.enums';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'investor_profiles', timestamps: true })
export class InvestorProfile extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('invp'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ required: true, unique: true })
  userId!: string;

  @Prop({ default: null, type: String })
  bankAccount!: string | null;

  @Prop({ default: null, type: String })
  bankName!: string | null;

  @Prop({ default: null, type: Date })
  bankVerifiedAt!: Date | null;

  @Prop({ default: null, enum: [...RISK_TOLERANCES, null], type: String })
  riskTolerance!: RiskTolerance | null;

  @Prop({ default: 'BASIC', enum: INVESTMENT_TIERS, type: String })
  investmentTier!: InvestmentTier;

  @Prop({ default: null, type: Date })
  riskAssessmentAt!: Date | null;
}
export const InvestorProfileSchema = configureSchema(
  SchemaFactory.createForClass(InvestorProfile),
);
