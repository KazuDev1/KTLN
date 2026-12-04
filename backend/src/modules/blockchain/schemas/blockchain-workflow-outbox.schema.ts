import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

export const WORKFLOW_DELIVERY_STATUSES = [
  'PENDING',
  'PROCESSING',
  'CONFIRMED',
  'RETRYING',
  'FAILED',
] as const;

export type WorkflowDeliveryStatus =
  (typeof WORKFLOW_DELIVERY_STATUSES)[number];

@Schema({ collection: 'blockchain_workflow_outbox', timestamps: true })
export class BlockchainWorkflowOutbox extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('bwo'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ required: true, unique: true, index: true, type: String })
  eventId!: string;

  @Prop({ enum: ['LOAN', 'INVESTMENT'], required: true, type: String })
  aggregateType!: 'LOAN' | 'INVESTMENT';

  @Prop({ required: true, index: true, type: String })
  aggregateId!: string;

  @Prop({ required: true, index: true, type: String })
  eventType!: string;

  @Prop({
    enum: ['BORROWER', 'INVESTOR', 'ADMIN', 'SYSTEM'],
    required: true,
    type: String,
  })
  actorRole!: 'BORROWER' | 'INVESTOR' | 'ADMIN' | 'SYSTEM';

  @Prop({ required: true, index: true, type: String })
  actorId!: string;

  @Prop({ required: true, index: true, type: String })
  subjectId!: string;

  @Prop({ required: true, type: String })
  idempotencyKey!: string;

  @Prop({ required: true, type: Object })
  details!: Record<string, string>;

  @Prop({ required: true, type: String })
  occurredAt!: string;

  @Prop({
    default: 'PENDING',
    enum: WORKFLOW_DELIVERY_STATUSES,
    index: true,
    required: true,
    type: String,
  })
  status!: WorkflowDeliveryStatus;

  @Prop({ default: 0, required: true, type: Number })
  attempts!: number;

  @Prop({ default: 8, required: true, type: Number })
  maxAttempts!: number;

  @Prop({ default: () => new Date(), index: true, type: Date })
  nextAttemptAt!: Date | null;

  @Prop({ default: null, type: String })
  lastErrorCode!: string | null;

  @Prop({ default: null, type: String })
  transactionId!: string | null;

  @Prop({ default: null, type: String })
  blockNumber!: string | null;

  @Prop({ default: null, type: String })
  recordedAt!: string | null;

  @Prop({ default: null, type: Date })
  confirmedAt!: Date | null;
}

export const BlockchainWorkflowOutboxSchema = configureSchema(
  SchemaFactory.createForClass(BlockchainWorkflowOutbox),
);

BlockchainWorkflowOutboxSchema.index({ status: 1, nextAttemptAt: 1 });
BlockchainWorkflowOutboxSchema.index({ subjectId: 1, createdAt: -1 });
BlockchainWorkflowOutboxSchema.index({ actorId: 1, createdAt: -1 });
