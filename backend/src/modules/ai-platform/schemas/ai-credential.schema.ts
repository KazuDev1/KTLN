import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import type { AiCredentialRuntimeStatus } from '../ai-platform.types';

@Schema({
  collection: 'ai_credentials',
  timestamps: { createdAt: true, updatedAt: true },
})
export class AiCredentialEntity extends PublicDocument {
  @Prop({ type: String, required: true, unique: true, index: true })
  id!: string;

  @Prop({ type: String, required: true, index: true })
  providerId!: string;

  @Prop({ type: String, required: true })
  label!: string;

  @Prop({ type: String, default: '' })
  encryptedSecret!: string;

  @Prop({ type: String, default: null, index: true })
  secretFingerprint!: string | null;

  @Prop({ type: String, default: '' })
  maskedSecret!: string;

  @Prop({ type: String, default: null })
  accountId!: string | null;

  @Prop({ type: Number, required: true, default: 1 })
  priority!: number;

  @Prop({ type: Boolean, required: true, default: true })
  enabled!: boolean;

  @Prop({ type: Number, default: 0 })
  requestCount!: number;

  @Prop({ type: Number, default: 0 })
  successCount!: number;

  @Prop({ type: Number, default: 0 })
  failedCount!: number;

  @Prop({ type: String, default: '' })
  todayDate!: string;

  @Prop({ type: Number, default: 0 })
  todayRequests!: number;

  @Prop({ type: Number, default: 0 })
  todayTokens!: number;

  @Prop({ type: Number, default: 0 })
  totalTokens!: number;

  @Prop({ type: Number, default: 0 })
  promptTokens!: number;

  @Prop({ type: Number, default: 0 })
  completionTokens!: number;

  @Prop({ type: String, default: null })
  lastUsedAt!: string | null;

  @Prop({ type: String, default: null })
  lastError!: string | null;

  @Prop({
    type: String,
    default: 'IDLE',
    enum: ['IDLE', 'OK', 'QUOTA_EXCEEDED', 'INVALID', 'TIMEOUT', 'ERROR'],
  })
  lastStatus!: AiCredentialRuntimeStatus;

  @Prop({ type: String, default: null })
  cooldownUntil!: string | null;
}

export const AiCredentialSchema = configureSchema(
  SchemaFactory.createForClass(AiCredentialEntity),
);
