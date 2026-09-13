import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'staff_refresh_tokens', timestamps: true })
export class StaffRefreshToken extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('stok'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true })
  staffUserId!: string;

  @Prop({ required: true, select: false, unique: true })
  tokenHash!: string;

  @Prop({ index: true, required: true })
  expiresAt!: Date;

  @Prop({ default: false, required: true })
  persistent!: boolean;

  @Prop({ default: null, index: true, type: Date })
  revokedAt!: Date | null;
}

export const StaffRefreshTokenSchema = configureSchema(
  SchemaFactory.createForClass(StaffRefreshToken),
);
