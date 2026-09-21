import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { generateCanonicalId } from '@common/utils/id-generator';
import {
  configureSchema,
  PublicDocument,
} from '@infra/database/schemas/base/base.schema';

@Schema({ collection: 'auto_invest_budget_transactions', timestamps: true })
export class AutoInvestBudgetTransaction extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('autobtx'),
    index: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true })
  configId!: string;

  @Prop({ index: true, required: true })
  investorId!: string;

  @Prop({ required: true })
  idempotencyKey!: string;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  amount!: Types.Decimal128;

  @Prop({ required: true })
  sourceSavingsAccountId!: string;

  @Prop({ default: 'PROCESSING', enum: ['PROCESSING', 'COMPLETED'] })
  status!: 'PROCESSING' | 'COMPLETED';
}

export const AutoInvestBudgetTransactionSchema = configureSchema(
  SchemaFactory.createForClass(AutoInvestBudgetTransaction),
);
AutoInvestBudgetTransactionSchema.index(
  { investorId: 1, idempotencyKey: 1 },
  { unique: true },
);
