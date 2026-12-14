import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'notifications', timestamps: true })
export class Notification extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('ntf'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ default: 'SYSTEM', required: true, type: String })
  type!: string;

  @Prop({ required: true })
  title!: string;

  @Prop({ required: true })
  body!: string;

  @Prop({ default: null, type: MongooseSchema.Types.Mixed })
  data!: Record<string, unknown> | null;

  @Prop({ default: null, type: Date })
  readAt!: Date | null;

  @Prop({ default: null, type: String })
  deduplicationKey!: string | null;
}
export const NotificationSchema = configureSchema(
  SchemaFactory.createForClass(Notification),
);
NotificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
NotificationSchema.index(
  { deduplicationKey: 1 },
  {
    unique: true,
    partialFilterExpression: { deduplicationKey: { $type: 'string' } },
  },
);
