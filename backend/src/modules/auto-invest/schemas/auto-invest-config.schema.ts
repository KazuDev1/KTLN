import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import {
  configureSchema,
  PublicDocument,
} from '@infra/database/schemas/base/base.schema';
import {
  generateCanonicalId,
  generateReferenceCode,
} from '@common/utils/id-generator';

export type AutoInvestStatus = 'ACTIVE' | 'PAUSED' | 'CANCELLED';
export type AutoInvestRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

@Schema({ _id: false })
export class AutoInvestTermRange {
  @Prop({ required: true, type: Number })
  minMonths!: number;

  @Prop({ required: true, type: Number })
  maxMonths!: number;
}

const AutoInvestTermRangeSchema =
  SchemaFactory.createForClass(AutoInvestTermRange);

@Schema({ collection: 'auto_invest_configs', timestamps: true })
export class AutoInvestConfig extends PublicDocument {
  @Prop({ type: [String], default: [] })
  earlySettlementAppliedKeys!: string[];
  @Prop({
    default: () => generateCanonicalId('autocfg'),
    index: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true, unique: true })
  investorId!: string;

  @Prop({
    default: 'ACTIVE',
    enum: ['ACTIVE', 'PAUSED', 'CANCELLED'],
    index: true,
  })
  status!: AutoInvestStatus;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  totalBudget!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  eligibleAmount!: Types.Decimal128;

  @Prop({
    default: () => Types.Decimal128.fromString('0'),
    type: SchemaTypes.Decimal128,
  })
  activePrincipal!: Types.Decimal128;

  /** Atomic same-document marker for exposure released by a secondary sale. */
  @Prop({ type: [String], default: [] })
  transferExposureAppliedKeys!: string[];

  @Prop({
    default: () => Types.Decimal128.fromString('0'),
    type: SchemaTypes.Decimal128,
  })
  reservedAmount!: Types.Decimal128;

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

  @Prop({ default: false })
  autoReinvest!: boolean;

  @Prop({ default: null, type: String })
  sourceSavingsAccountId!: string | null;

  @Prop({
    default: () => generateReferenceCode('AUT'),
    index: true,
    unique: true,
  })
  mandateCode!: string;

  @Prop({ default: 1 })
  mandateVersion!: number;

  @Prop({ required: true })
  mandateDocumentHash!: string;

  @Prop({ required: true })
  signedAt!: Date;

  @Prop({ default: 1 })
  configVersion!: number;

  @Prop({ default: null, index: true, type: String })
  currentConfigVersionId!: string | null;

  @Prop({ default: null, index: true, type: String })
  currentSignedConfigVersionId!: string | null;

  @Prop({ default: null, type: Date })
  pausedAt!: Date | null;

  @Prop({ default: null, type: Date })
  cancelledAt!: Date | null;

  /** Successful match time used for least-recently-matched ordering. */
  @Prop({ default: null, index: true, type: Date })
  lastMatchedAt!: Date | null;

  /** Durable idempotency markers for top-ups applied to eligibleAmount. */
  @Prop({ default: [], select: false, type: [String] })
  appliedTopUpTransactionIds!: string[];
}

export const AutoInvestConfigSchema = configureSchema(
  SchemaFactory.createForClass(AutoInvestConfig),
);
AutoInvestConfigSchema.index({ status: 1, updatedAt: 1 });
AutoInvestConfigSchema.index({ status: 1, lastMatchedAt: 1, createdAt: 1 });
