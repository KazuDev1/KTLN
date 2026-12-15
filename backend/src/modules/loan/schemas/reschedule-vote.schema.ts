import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

export const RESCHEDULE_VOTE_DECISIONS = ['APPROVE', 'REJECT'] as const;
export type RescheduleVoteDecision = (typeof RESCHEDULE_VOTE_DECISIONS)[number];

@Schema({ collection: 'reschedule_votes', timestamps: true })
export class RescheduleVote extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('resvote'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ immutable: true, index: true, required: true, type: String })
  requestId!: string;

  @Prop({ immutable: true, index: true, required: true, type: String })
  loanId!: string;

  @Prop({ immutable: true, index: true, required: true, type: String })
  investorId!: string;

  @Prop({ immutable: true, required: true, type: String })
  investmentId!: string;

  @Prop({
    enum: RESCHEDULE_VOTE_DECISIONS,
    immutable: true,
    required: true,
    type: String,
  })
  decision!: RescheduleVoteDecision;

  @Prop({ immutable: true, required: true, type: SchemaTypes.Decimal128 })
  votingPrincipalSnapshot!: Types.Decimal128;

  /** Ratio in [0, 1], frozen when the voting session opens. */
  @Prop({
    immutable: true,
    max: 1,
    min: 0,
    required: true,
    type: SchemaTypes.Decimal128,
  })
  votingWeight!: Types.Decimal128;

  @Prop({ immutable: true, required: true, type: String })
  proposalHash!: string;

  @Prop({ immutable: true, required: true, type: String })
  consentStatement!: string;

  @Prop({ immutable: true, required: true, type: String })
  consentVersion!: string;

  @Prop({ default: null, immutable: true, type: String })
  verificationReference!: string | null;

  @Prop({ default: null, immutable: true, type: String })
  ipAddress!: string | null;

  @Prop({ default: null, immutable: true, type: String })
  userAgent!: string | null;

  @Prop({
    default: () => new Date(),
    immutable: true,
    required: true,
    type: Date,
  })
  votedAt!: Date;
}

export const RescheduleVoteSchema = configureSchema(
  SchemaFactory.createForClass(RescheduleVote),
);
RescheduleVoteSchema.index(
  { requestId: 1, investorId: 1 },
  { name: 'unique_reschedule_vote_per_investor', unique: true },
);
RescheduleVoteSchema.index({ investorId: 1, createdAt: -1 });
RescheduleVoteSchema.index({ requestId: 1, decision: 1 });
