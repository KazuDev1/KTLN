import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

@Schema({ collection: 'fineract_clients', timestamps: true })
export class FineractClientMapping extends PublicDocument {
  @Prop({ required: true, index: true, unique: true })
  userId!: string;

  @Prop({ required: true })
  clientId!: string;

  @Prop({ default: null, type: String })
  accountNo!: string | null;

  @Prop({ required: true })
  externalId!: string;

  @Prop({ default: null, type: Number })
  officeId!: number | null;

  @Prop({ default: 'PENDING', type: String })
  status!: string;

  @Prop({ default: null, type: Date })
  activatedAt!: Date | null;

  @Prop({ default: 'SYNCED', type: String })
  syncStatus!: string;

  @Prop({ default: null, type: Date })
  lastSyncedAt!: Date | null;
}

export type FineractClientMappingDocument =
  HydratedDocument<FineractClientMapping>;
export const FineractClientMappingSchema = configureSchema(
  SchemaFactory.createForClass(FineractClientMapping),
);
FineractClientMappingSchema.index(
  { clientId: 1 },
  {
    partialFilterExpression: { clientId: { $type: 'string' } },
    unique: true,
  },
);
FineractClientMappingSchema.index(
  { externalId: 1 },
  {
    partialFilterExpression: { externalId: { $type: 'string' } },
    unique: true,
  },
);
