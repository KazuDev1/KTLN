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
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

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
}
export const SystemSettingSchema = configureSchema(
  SchemaFactory.createForClass(SystemSetting),
);
