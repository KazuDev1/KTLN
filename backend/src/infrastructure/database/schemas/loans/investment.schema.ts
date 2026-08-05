import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { INVESTMENT_STATUSES } from '../database.enums';
import type { InvestmentStatus } from '../database.enums';
import { PublicDocument, configureSchema } from '../base/base.schema';

@Schema({ collection: 'investments', timestamps: true })
export class Investment extends PublicDocument {
  @Prop({ index: true, required: true })
  investorId!: string;

  @Prop({ index: true, required: true })
  loanId!: string;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  amount!: Types.Decimal128;

  @Prop({
    default: 'PENDING',
    enum: INVESTMENT_STATUSES,
    index: true,
    type: String,
  })
  status!: InvestmentStatus;

  @Prop({ default: null, type: String })
  blockchainTxId!: string | null;
}
export const InvestmentSchema = configureSchema(
  SchemaFactory.createForClass(Investment),
);
InvestmentSchema.index({ investorId: 1, status: 1, createdAt: -1 });
