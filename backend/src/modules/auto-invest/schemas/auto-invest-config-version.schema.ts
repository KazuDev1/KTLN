import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { generateCanonicalId } from '@common/utils/id-generator';
import {
  configureSchema,
  PublicDocument,
} from '@infra/database/schemas/base/base.schema';
import {
  AutoInvestRiskLevel,
  AutoInvestTermRange,
} from './auto-invest-config.schema';

export type AutoInvestConfigChangeType =
  | 'INITIAL_MANDATE'
  | 'MANDATE_EXPANSION'
  | 'RESTRICTION'
  | 'RESTORE_WITHIN_MANDATE';

export type AutoInvestAuthorizationMethod = 'SESSION' | 'PIN_SMART_OTP';

const AutoInvestTermRangeSchema =
  SchemaFactory.createForClass(AutoInvestTermRange);

@Schema({ collection: 'auto_invest_config_versions', timestamps: true })
export class AutoInvestConfigVersion extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('autocfgv'),
    index: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true })
  mandateId!: string;

  @Prop({ required: true, type: Number })
  version!: number;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  totalBudget!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  perLoanAmount!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  perBorrowerLimit!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  minInterestRate!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  maxInterestRate!: Types.Decimal128;

  @Prop({ required: true, type: [AutoInvestTermRangeSchema] })
  termRanges!: AutoInvestTermRange[];

  @Prop({ enum: ['LOW', 'MEDIUM', 'HIGH'], required: true, type: [String] })
  riskLevels!: AutoInvestRiskLevel[];

  @Prop({ required: true, type: [Number] })
  loanProductIds!: number[];

  @Prop({ default: null, type: String })
  sourceSavingsAccountId!: string | null;

  @Prop({
    enum: [
      'INITIAL_MANDATE',
      'MANDATE_EXPANSION',
      'RESTRICTION',
      'RESTORE_WITHIN_MANDATE',
    ],
    required: true,
    type: String,
  })
  changeType!: AutoInvestConfigChangeType;

  @Prop({
    enum: ['SESSION', 'PIN_SMART_OTP'],
    required: true,
    type: String,
  })
  authorizationMethod!: AutoInvestAuthorizationMethod;

  @Prop({ default: null, type: String })
  smartOtpVerificationReference!: string | null;

  @Prop({ default: null, index: true, type: String })
  parentSignedVersionId!: string | null;

  @Prop({ required: true })
  mandateDocumentHash!: string;

  @Prop({ default: null, type: Date })
  signedAt!: Date | null;
}

export const AutoInvestConfigVersionSchema = configureSchema(
  SchemaFactory.createForClass(AutoInvestConfigVersion),
);
AutoInvestConfigVersionSchema.index(
  { mandateId: 1, version: 1 },
  { unique: true },
);
