import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

@Schema({ collection: 'staff_refresh_tokens', timestamps: true })
export class StaffRefreshToken extends PublicDocument {
  @Prop({ index: true, required: true })
  staffUserId!: string;

  @Prop({ required: true, select: false, unique: true })
  tokenHash!: string;

  @Prop({ index: true, required: true })
  expiresAt!: Date;

  @Prop({ default: null, index: true, type: Date })
  revokedAt!: Date | null;
}

export const StaffRefreshTokenSchema = configureSchema(
  SchemaFactory.createForClass(StaffRefreshToken),
);
