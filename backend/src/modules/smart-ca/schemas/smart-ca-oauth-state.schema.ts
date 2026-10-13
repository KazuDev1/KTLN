import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'smart_ca_oauth_states', timestamps: true })
export class SmartCaOAuthState extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('scstate'),
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true, type: String })
  userId!: string;

  @Prop({ required: true, select: false, type: String, unique: true })
  stateHash!: string;

  @Prop({ default: null, type: String })
  redirectTarget!: string | null;

  @Prop({ index: true, required: true, type: Date })
  expiresAt!: Date;

  @Prop({ default: null, index: true, type: Date })
  usedAt!: Date | null;
}

export const SmartCaOAuthStateSchema = configureSchema(
  SchemaFactory.createForClass(SmartCaOAuthState),
);
SmartCaOAuthStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
