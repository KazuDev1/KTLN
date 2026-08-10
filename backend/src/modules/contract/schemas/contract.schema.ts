import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  CONTRACT_STATUSES,
  CONTRACT_TYPES,
} from '@infra/database/schemas/database.enums';
import type {
  ContractStatus,
  ContractType,
} from '@infra/database/schemas/database.enums';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

@Schema({ collection: 'contracts', timestamps: true })
export class Contract extends PublicDocument {
  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ default: null, index: true, type: String })
  loanId!: string | null;

  @Prop({ default: null, index: true, type: String })
  investmentId!: string | null;

  @Prop({ enum: CONTRACT_TYPES, required: true, type: String })
  type!: ContractType;

  @Prop({ type: Object, default: {} })
  termsSnapshot!: Record<string, any>;

  @Prop({ type: Object, default: {} })
  identitySnapshot!: Record<string, any>;

  @Prop({ default: 'PENDING', enum: CONTRACT_STATUSES, type: String })
  status!: ContractStatus;

  @Prop({ required: true })
  documentHash!: string;

  @Prop({ default: null, type: String })
  blockchainTxId!: string | null;

  @Prop({ default: null, type: Date })
  signedAt!: Date | null;
}
export const ContractSchema = configureSchema(
  SchemaFactory.createForClass(Contract),
);
ContractSchema.index({ userId: 1, type: 1, createdAt: -1 });
ContractSchema.index(
  { loanId: 1 },
  { unique: true, partialFilterExpression: { loanId: { $type: 'string' } } },
);
