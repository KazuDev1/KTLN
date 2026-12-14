import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import type {
  AiNormalizedErrorCategory,
  AiTaskKey,
} from '../ai-platform.types';

@Schema({
  collection: 'ai_usage_logs',
  timestamps: { createdAt: true, updatedAt: false },
})
export class AiUsageLogEntity extends PublicDocument {
  @Prop({ type: String, required: true, unique: true, index: true })
  id!: string;

  @Prop({ type: String, required: true, index: true })
  dateKey!: string;

  @Prop({ type: String, required: true, index: true })
  taskKey!: AiTaskKey | 'connection_test' | 'prompt_preview';

  @Prop({ type: String, required: true, index: true })
  providerId!: string;

  @Prop({ type: String, required: true })
  providerCode!: string;

  @Prop({ type: String, required: true })
  providerName!: string;

  @Prop({ type: String, required: true, index: true })
  modelId!: string;

  @Prop({ type: String, default: null })
  credentialId!: string | null;

  @Prop({ type: String, default: null })
  credentialLabel!: string | null;

  @Prop({ type: Boolean, required: true, index: true })
  ok!: boolean;

  @Prop({ type: String, default: null })
  errorCategory!: AiNormalizedErrorCategory | null;

  @Prop({ type: Number, default: null })
  httpStatus!: number | null;

  @Prop({ type: Number, required: true })
  latencyMs!: number;

  @Prop({ type: Number, default: 0 })
  promptTokens!: number;

  @Prop({ type: Number, default: 0 })
  completionTokens!: number;

  @Prop({ type: Number, default: 0 })
  totalTokens!: number;

  @Prop({ type: Boolean, default: false })
  tokenUsageAvailable!: boolean;

  @Prop({ type: String, default: null })
  errorMessage!: string | null;

  @Prop({ type: Boolean, default: false })
  isTest!: boolean;
}

export const AiUsageLogSchema = configureSchema(
  SchemaFactory.createForClass(AiUsageLogEntity),
);
AiUsageLogSchema.index({ createdAt: -1 });
