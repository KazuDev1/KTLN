import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import type { OverdueConfiguration } from '../overdue-policy.types';

/** Immutable rule snapshot used by older loans after admins change settings. */
@Schema({
  collection: 'overdue_policy_versions',
  timestamps: { createdAt: true, updatedAt: false },
})
export class OverduePolicyVersion extends PublicDocument {
  @Prop({ type: String, required: true, unique: true, index: true })
  version!: string;

  /** Optional for compatibility with historical snapshots written before revisions. */
  @Prop({ type: Number, index: true })
  revision?: number;

  @Prop({ type: String, required: true })
  legalPolicyVersion!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  configuration!: OverdueConfiguration;

  @Prop({ type: String, required: true })
  createdBy!: string;
}

export const OverduePolicyVersionSchema = configureSchema(
  SchemaFactory.createForClass(OverduePolicyVersion),
);
