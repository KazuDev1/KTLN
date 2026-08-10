import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

@Schema({ collection: 'savings_accounts', timestamps: true })
export class SavingsAccount extends PublicDocument {
  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ required: true, index: true })
  fineractClientId!: string;

  @Prop({ required: true })
  fineractSavingsAccountId!: string;

  @Prop({ required: true })
  fineractProductId!: string;

  @Prop({ default: null, type: String })
  accountNo!: string | null;

  @Prop({ default: 'ACTIVE', type: String })
  status!: string;

  @Prop({ default: null, type: Date })
  activatedAt!: Date | null;
}

export type SavingsAccountDocument = HydratedDocument<SavingsAccount>;
export const SavingsAccountSchema = configureSchema(
  SchemaFactory.createForClass(SavingsAccount),
);
SavingsAccountSchema.index(
  { fineractSavingsAccountId: 1 },
  {
    partialFilterExpression: { fineractSavingsAccountId: { $type: 'string' } },
    unique: true,
  },
);
