import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'refresh_tokens', timestamps: true })
export class RefreshToken extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('tok'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ required: true, select: false, unique: true })
  tokenHash!: string;

  @Prop({ index: true, required: true })
  expiresAt!: Date;

  @Prop({ default: null, index: true, type: Date })
  revokedAt!: Date | null;
}

export const RefreshTokenSchema = configureSchema(
  SchemaFactory.createForClass(RefreshToken),
);
