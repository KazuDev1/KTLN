import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

const SMART_OTP_STATUSES = ['PENDING', 'ACTIVE', 'DISABLED'] as const;
export type SmartOtpStatus = (typeof SMART_OTP_STATUSES)[number];

@Schema({ collection: 'smart_otp_credentials', timestamps: true })
export class SmartOtpCredential extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('sotp'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ required: true, index: true, unique: true })
  userId!: string;

  /** AES-256-GCM encrypted TOTP secret (base64 encoded ciphertext:iv:tag) */
  @Prop({ required: true, select: false, type: String })
  secretEncrypted!: string;

  @Prop({ default: 'PENDING', enum: SMART_OTP_STATUSES, type: String })
  status!: SmartOtpStatus;

  /** Binds a locally provisioned secret to one pending activation attempt. */
  @Prop({ default: null, type: String })
  activationId!: string | null;

  @Prop({ default: 'SHA1', type: String })
  algorithm!: string;

  @Prop({ default: 6, type: Number })
  digits!: number;

  @Prop({ default: 30, type: Number })
  period!: number;

  @Prop({ default: null, type: Date })
  activatedAt!: Date | null;

  @Prop({ default: null, type: Date })
  lastVerifiedAt!: Date | null;

  /** TOTP time step of the last successfully used OTP (replay protection) */
  @Prop({ default: null, type: Number })
  lastUsedTimeStep!: number | null;

  /** Consecutive failed verification attempts */
  @Prop({ default: 0, type: Number })
  failedAttempts!: number;

  /** Lockout expiry after too many failed attempts */
  @Prop({ default: null, type: Date })
  lockedUntil!: Date | null;
}

export type SmartOtpCredentialDocument = HydratedDocument<SmartOtpCredential>;
export const SmartOtpCredentialSchema = configureSchema(
  SchemaFactory.createForClass(SmartOtpCredential),
);
