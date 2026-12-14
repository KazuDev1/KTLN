import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import type { AiModelCapabilities, AiModelType } from '../ai-platform.types';

@Schema({
  collection: 'ai_models',
  timestamps: { createdAt: true, updatedAt: true },
})
export class AiModelEntity extends PublicDocument {
  @Prop({ type: String, required: true, unique: true, index: true })
  id!: string;

  @Prop({ type: String, required: true, index: true })
  providerId!: string;

  @Prop({ type: String, required: true })
  modelId!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({
    type: String,
    required: true,
    default: 'chat',
    enum: ['chat', 'reasoning', 'embedding', 'vision'],
  })
  modelType!: AiModelType;

  @Prop({ type: Number, default: 128_000 })
  contextWindow!: number;

  @Prop({ type: Number, default: 4_096 })
  maxOutputTokens!: number;

  @Prop({ type: Number, default: 0.3 })
  defaultTemperature!: number;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  capabilities!: AiModelCapabilities;

  @Prop({ type: Boolean, default: true })
  enabled!: boolean;

  @Prop({ type: Boolean, default: false })
  isDefault!: boolean;

  @Prop({ type: Number, default: 1 })
  priority!: number;

  @Prop({
    type: String,
    default: 'manual',
    enum: ['synced', 'manual', 'preset'],
  })
  source!: 'synced' | 'manual' | 'preset';

  @Prop({ type: String, default: 'free', enum: ['free', 'paid'] })
  billingTier!: 'free' | 'paid';
}

export const AiModelSchema = configureSchema(
  SchemaFactory.createForClass(AiModelEntity),
);
AiModelSchema.index({ providerId: 1, modelId: 1 }, { unique: true });
