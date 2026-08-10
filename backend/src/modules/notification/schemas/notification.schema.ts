import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

@Schema({ collection: 'notifications', timestamps: true })
export class Notification extends PublicDocument {
  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ required: true })
  type!: string;

  @Prop({ required: true })
  title!: string;

  @Prop({ required: true })
  body!: string;

  @Prop({ default: null, type: MongooseSchema.Types.Mixed })
  data!: Record<string, unknown> | null;

  @Prop({ default: null, type: Date })
  readAt!: Date | null;
}
export const NotificationSchema = configureSchema(
  SchemaFactory.createForClass(Notification),
);
NotificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
