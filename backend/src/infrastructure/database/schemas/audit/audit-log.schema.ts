import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';
import { configureSchema } from '../base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({
  collection: 'audit_logs',
  timestamps: { createdAt: true, updatedAt: false },
})
export class AuditLog {
  @Prop({
    default: () => generateCanonicalId('aud'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ default: null, index: true, type: String })
  actorUserId!: string | null;

  @Prop({ required: true })
  action!: string;

  @Prop({ required: true })
  targetType!: string;

  @Prop({ required: true })
  targetId!: string;

  @Prop({ required: true })
  result!: string;

  @Prop({ default: null, type: String })
  correlationId!: string | null;

  @Prop({ default: null, type: MongooseSchema.Types.Mixed })
  metadata!: Record<string, unknown> | null;

  createdAt!: Date;
}
export const AuditLogSchema = configureSchema(
  SchemaFactory.createForClass(AuditLog),
);
AuditLogSchema.index({ createdAt: -1 });
