import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

/**
 * Fineract savings account mapping/read model. New simulated-bank fields are
 * optional so legacy savings mappings remain readable during migration.
 */
@Schema({ collection: 'savings_accounts', timestamps: true })
export class SavingsAccount extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('sacc'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ required: true, index: true })
  fineractClientId!: string;

  @Prop({ required: true })
  fineractSavingsAccountId!: string;

  @Prop({ required: true })
  fineractProductId!: string;

  @Prop({ default: null, index: true, type: String })
  savingsProductId!: string | null;

  @Prop({ default: null, type: String })
  accountNo!: string | null;

  @Prop({ default: 'ACTIVE', type: String })
  status!: string;

  @Prop({ default: null, type: Date })
  activatedAt!: Date | null;

  @Prop({ default: null, index: true, type: String })
  bankCode!: string | null;

  @Prop({ default: null, type: String })
  bankName!: string | null;

  @Prop({ default: null, type: String })
  currency!: string | null;

  @Prop({ default: 'FINERACT_SIMULATION', type: String })
  provider!: string;

  @Prop({ default: false, type: Boolean })
  isDefault!: boolean;

  @Prop({ default: null, type: Date })
  linkedAt!: Date | null;

  @Prop({ default: null, type: Date })
  lastSyncedAt!: Date | null;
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
SavingsAccountSchema.index(
  { userId: 1, bankCode: 1 },
  { partialFilterExpression: { bankCode: { $type: 'string' } }, unique: true },
);
