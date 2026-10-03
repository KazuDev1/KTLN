import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import {
  configureSchema,
  PublicDocument,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'auto_invest_executions', timestamps: true })
export class AutoInvestExecution extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('autoexec'),
    index: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true })
  configId!: string;

  @Prop({ required: true })
  configVersion!: number;

  @Prop({ default: null, index: true, type: String })
  configVersionId!: string | null;

  @Prop({ index: true, required: true })
  investorId!: string;

  @Prop({ index: true, required: true })
  loanId!: string;

  @Prop({ index: true, required: true })
  borrowerId!: string;

  /** Null only for executions created before batch accumulation was introduced. */
  @Prop({ default: null, index: true, type: String })
  batchId!: string | null;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  amount!: Types.Decimal128;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  unitAmount!: Types.Decimal128 | null;

  @Prop({ default: null, min: 1, type: Number })
  unitCount!: number | null;

  @Prop({
    default: 'RESERVED',
    enum: [
      'RESERVED',
      'PROCESSING',
      'COMPLETED',
      'FAILED',
      'RECONCILIATION_REQUIRED',
    ],
    index: true,
  })
  status!: string;

  @Prop({ default: null, index: true, type: String })
  investmentId!: string | null;

  @Prop({ index: true, required: true, unique: true })
  idempotencyKey!: string;

  @Prop({ default: null, type: String })
  failureCode!: string | null;

  @Prop({ default: null, type: Object })
  criteriaSnapshot!: Record<string, unknown> | null;
}

export const AutoInvestExecutionSchema = configureSchema(
  SchemaFactory.createForClass(AutoInvestExecution),
);
AutoInvestExecutionSchema.index({ configId: 1, loanId: 1, createdAt: -1 });
AutoInvestExecutionSchema.index({ batchId: 1, loanId: 1 });
