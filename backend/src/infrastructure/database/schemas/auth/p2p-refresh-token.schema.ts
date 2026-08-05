import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { PublicDocument, configureSchema } from '../base/base.schema';

@Schema({ collection: 'refresh_tokens', timestamps: true })
export class P2pRefreshToken extends PublicDocument {
  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ required: true, select: false, unique: true })
  tokenHash!: string;

  @Prop({ index: true, required: true })
  expiresAt!: Date;

  @Prop({ default: null, index: true, type: Date })
  revokedAt!: Date | null;
}
export const P2pRefreshTokenSchema = configureSchema(
  SchemaFactory.createForClass(P2pRefreshToken),
);
