import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import type {
  AiCredentialRotationStrategy,
  AiFallbackTarget,
  AiModelCapabilities,
  AiTaskKey,
} from '../ai-platform.types';

@Schema({
  collection: 'ai_routing_rules',
  timestamps: { createdAt: true, updatedAt: true },
})
export class AiRoutingRuleEntity extends PublicDocument {
  @Prop({ type: String, required: true, unique: true, index: true })
  id!: string;

  @Prop({
    type: String,
    required: true,
    unique: true,
    index: true,
    enum: ['general', 'loan_recommendation', 'staff_chatbot'],
  })
  taskKey!: AiTaskKey;

  @Prop({ type: String, required: true })
  label!: string;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: Boolean, default: true })
  enabled!: boolean;

  @Prop({ type: String, required: true })
  primaryProviderId!: string;

  @Prop({ type: String, required: true })
  primaryModelId!: string;

  @Prop({ type: [MongooseSchema.Types.Mixed], default: [] })
  fallbackTargets!: AiFallbackTarget[];

  @Prop({
    type: String,
    default: 'priority',
    enum: ['priority', 'round_robin', 'healthy_first'],
  })
  rotationStrategy!: AiCredentialRotationStrategy;

  @Prop({ type: Number, default: 0.3 })
  temperature!: number;

  @Prop({ type: Number, default: 512 })
  maxTokens!: number;

  @Prop({ type: Number, default: 420 })
  maxOutputChars!: number;

  @Prop({ type: Number, default: 12_000 })
  timeoutMs!: number;

  @Prop({ type: Number, default: 1 })
  maxRetries!: number;

  @Prop({ type: Boolean, default: false })
  allowPaidFallback!: boolean;

  @Prop({ type: String, default: '' })
  systemPrompt!: string;

  @Prop({ type: String, default: '' })
  defaultSystemPrompt!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  requiredCapabilities!: Partial<AiModelCapabilities>;

  @Prop({ type: String, default: null })
  updatedBy!: string | null;
}

export const AiRoutingRuleSchema = configureSchema(
  SchemaFactory.createForClass(AiRoutingRuleEntity),
);
