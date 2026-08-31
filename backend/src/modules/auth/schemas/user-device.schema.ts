import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'user_devices', timestamps: true })
export class UserDevice extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('dev'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ required: true })
  deviceId!: string;

  @Prop({ default: null, type: String })
  deviceName!: string | null;

  @Prop({ default: null, type: String })
  platform!: string | null;

  @Prop({ default: false })
  biometricEnabled!: boolean;

  @Prop({ default: null, select: false, type: String })
  biometricTokenHash!: string | null;

  @Prop({ default: null, type: Date })
  expiresAt!: Date | null;

  @Prop({ default: null, type: Date })
  lastUsedAt!: Date | null;

  @Prop({ default: null, index: true, type: Date })
  revokedAt!: Date | null;
}
export type UserDeviceDocument = HydratedDocument<UserDevice>;
export const UserDeviceSchema = configureSchema(
  SchemaFactory.createForClass(UserDevice),
);
UserDeviceSchema.index({ userId: 1, deviceId: 1 }, { unique: true });
