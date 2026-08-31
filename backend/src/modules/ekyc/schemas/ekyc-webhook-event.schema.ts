import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'ekyc_webhook_events', timestamps: true })
export class EkycWebhookEvent extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('ewhk'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true })
  sessionId!: string;

  @Prop({ required: true, unique: true })
  providerEventId!: string;

  @Prop({ required: true })
  eventType!: string;
}
export const EkycWebhookEventSchema = configureSchema(
  SchemaFactory.createForClass(EkycWebhookEvent),
);
