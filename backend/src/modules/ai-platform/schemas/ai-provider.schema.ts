import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import type {
  AiAdapterType,
  AiAuthType,
  AiBillingMode,
  AiProviderConfigMetadata,
  AiRateLimitConfig,
} from '../ai-platform.types';

@Schema({
  collection: 'ai_providers',
  timestamps: { createdAt: true, updatedAt: true },
})
export class AiProviderEntity extends PublicDocument {
  @Prop({ type: String, required: true, unique: true, index: true })
  id!: string;

  @Prop({ type: String, required: true, unique: true, index: true })
  code!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({
    type: String,
    required: true,
    enum: ['gemini', 'cloudflare', 'openai_compatible'],
  })
  adapterType!: AiAdapterType;

  @Prop({ type: String, required: true })
  baseUrl!: string;

  @Prop({
    type: String,
    required: true,
    enum: ['api_key', 'bearer', 'custom_header', 'none'],
  })
  authType!: AiAuthType;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  customHeaders!: Record<string, string>;

  @Prop({ type: String, required: true })
  defaultModelId!: string;

  @Prop({ type: Number, required: true, default: 1 })
  priority!: number;

  @Prop({ type: Number, required: true, default: 12_000 })
  timeoutMs!: number;

  @Prop({ type: Number, required: true, default: 1 })
  maxRetries!: number;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  rateLimitConfig!: AiRateLimitConfig;

  @Prop({
    type: String,
    required: true,
    enum: ['free', 'paid', 'mixed'],
    default: 'free',
  })
  billingMode!: AiBillingMode;

  @Prop({ type: Boolean, required: true, default: false })
  allowPaidFallback!: boolean;

  @Prop({ type: Boolean, required: true, default: true })
  enabled!: boolean;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  providerConfig!: AiProviderConfigMetadata;

  @Prop({ type: String, default: null })
  lastTestAt!: string | null;

  @Prop({ type: String, default: null })
  lastTestStatus!: string | null;

  @Prop({ type: String, default: null })
  lastTestMessage!: string | null;
}

export const AiProviderSchema = configureSchema(
  SchemaFactory.createForClass(AiProviderEntity),
);
