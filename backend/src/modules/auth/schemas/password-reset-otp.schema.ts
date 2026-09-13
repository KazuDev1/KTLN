import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'password_reset_otps', timestamps: true })
export class PasswordResetOtp extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('prot'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true, unique: true })
  requestId!: string;

  @Prop({ index: true, required: true })
  userId!: string;

  @Prop({ required: true, select: false, type: String })
  phoneNumberHash!: string;

  @Prop({ required: true, select: false, type: String })
  otpHash!: string;

  @Prop({ default: 0, type: Number })
  failedAttempts!: number;

  @Prop({ index: true, required: true, type: Date })
  expiresAt!: Date;

  @Prop({ default: null, type: Date })
  usedAt!: Date | null;

  @Prop({ default: null, type: Date })
  deliveryFailedAt!: Date | null;
}

export const PasswordResetOtpSchema = configureSchema(
  SchemaFactory.createForClass(PasswordResetOtp),
);

PasswordResetOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
PasswordResetOtpSchema.index({ userId: 1, usedAt: 1, expiresAt: 1 });
