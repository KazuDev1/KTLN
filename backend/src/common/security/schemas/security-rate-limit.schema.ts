import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { configureSchema, PublicDocument } from '@infra/database/schemas/base/base.schema';

@Schema({ collection: 'security_rate_limits', timestamps: true })
export class SecurityRateLimitRecord extends PublicDocument {
  @Prop({ index: true, required: true, unique: true })
  bucketHash!: string;

  @Prop({ default: 0, required: true })
  count!: number;

  @Prop({ index: true, required: true, type: Date })
  expiresAt!: Date;
}

export const SecurityRateLimitRecordSchema = configureSchema(
  SchemaFactory.createForClass(SecurityRateLimitRecord),
);
SecurityRateLimitRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
