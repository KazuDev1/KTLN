import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

/** Admin portal settings sections allowed to persist configuration. */
export const SETTINGS_SECTIONS = [
  'general',
  'security',
  'authentication',
  'notifications',
  'appearance',
  'localization',
  'organization',
  'audit-log',
  'api-webhooks',
  'loan-risk',
  'disbursement',
  'overdue',
  'credit-score-limits',
  'platform-fee-policy',
  'early-settlement-policy',
  'funding',
  'contract-signing',
  'ai-assistant',
  'turnstile',
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/** Operational threshold used by the loan-review auto-approval policy. */
export const DEFAULT_AUTO_APPROVAL_THRESHOLD = 0.25;
export const DEFAULT_AUTO_APPROVAL_ENABLED = true;
export const DEFAULT_ASSISTED_REVIEW_THRESHOLD: number | null = null;
export const DEFAULT_MAX_AUTO_APPROVAL_AMOUNT: number | null = null;
/** Operational default; this is not the AI credit-approval threshold. */
export const DEFAULT_AUTO_DISBURSEMENT_ENABLED = true;
export const DEFAULT_FUNDING_DURATION_DAYS = 30;
export const DEFAULT_ALLOW_FUNDING_EXTENSION = true;
export { DEFAULT_AUTO_DISBURSEMENT_THRESHOLD } from '@modules/loan/loan-disbursement.policy';

@Schema({
  collection: 'system_settings',
  timestamps: { createdAt: true, updatedAt: true },
})
export class SystemSetting extends PublicDocument {
  @Prop({
    required: true,
    unique: true,
    enum: SETTINGS_SECTIONS,
    index: true,
    type: String,
  })
  section!: SettingsSection;

  /** Arbitrary JSON payload written by the admin portal settings screens. */
  @Prop({ required: true, type: MongooseSchema.Types.Mixed })
  value!: Record<string, unknown>;

  @Prop({ default: null, type: String })
  updatedBy!: string | null;

  /** Monotonic revision used by versioned policy sections such as overdue. */
  @Prop({ default: null, type: Number })
  revision?: number | null;
}
export const SystemSettingSchema = configureSchema(
  SchemaFactory.createForClass(SystemSetting),
);
