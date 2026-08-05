import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { EKYC_STATUSES } from '../database.enums';
import type { EkycStatus } from '../database.enums';
import { PublicDocument, configureSchema } from '../base/base.schema';

@Schema({ collection: 'ekyc_sessions', timestamps: true })
export class EkycSession extends PublicDocument {
  @Prop({ index: true, required: true })
  profileId!: string;

  @Prop({ required: true, unique: true })
  providerSessionId!: string;

  @Prop({
    default: 'IN_PROGRESS',
    enum: EKYC_STATUSES,
    index: true,
    type: String,
  })
  status!: EkycStatus;

  @Prop({ index: true, required: true })
  expiresAt!: Date;

  @Prop({ default: null, type: Date })
  submittedAt!: Date | null;
}
export const EkycSessionSchema = configureSchema(
  SchemaFactory.createForClass(EkycSession),
);
