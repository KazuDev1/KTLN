import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { RescheduleAddendum } from './reschedule-addendum.schema';
import { SchemaTypes, Types } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

export const RESCHEDULE_REQUEST_STATUSES = [
  'DRAFT',
  'PENDING_VOTE',
  'APPROVED',
  'REJECTED',
  'APPLYING',
  'APPLIED',
  'APPLY_FAILED',
  'CANCELLED',
] as const;
export type RescheduleRequestStatus =
  (typeof RESCHEDULE_REQUEST_STATUSES)[number];

export const OPEN_RESCHEDULE_REQUEST_STATUSES: RescheduleRequestStatus[] = [
  'DRAFT',
  'PENDING_VOTE',
  'APPROVED',
  'APPLYING',
  'APPLY_FAILED',
];

@Schema({ _id: false })
export class RescheduleScheduleItemSnapshot {
  @Prop({ required: true, type: Number })
  installmentNumber!: number;

  @Prop({ required: true, type: Date })
  dueDate!: Date;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  principal!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  interest!: Types.Decimal128;

  @Prop({
    default: () => Types.Decimal128.fromString('0'),
    type: SchemaTypes.Decimal128,
  })
  fees!: Types.Decimal128;

  @Prop({
    default: () => Types.Decimal128.fromString('0'),
    type: SchemaTypes.Decimal128,
  })
  penalties!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  total!: Types.Decimal128;

  @Prop({ default: null, type: String })
  status!: string | null;
}
export const RescheduleScheduleItemSnapshotSchema =
  SchemaFactory.createForClass(RescheduleScheduleItemSnapshot);

@Schema({ _id: false })
export class RescheduleOutstandingSnapshot {
  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  principal!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  interest!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  fees!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  penalties!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  total!: Types.Decimal128;
}
export const RescheduleOutstandingSnapshotSchema = SchemaFactory.createForClass(
  RescheduleOutstandingSnapshot,
);

@Schema({ _id: false })
export class RescheduleVoterSnapshot {
  @Prop({ immutable: true, required: true, type: String })
  investorId!: string;

  @Prop({ default: [], immutable: true, required: true, type: [String] })
  investmentIds!: string[];

  @Prop({ immutable: true, required: true, type: SchemaTypes.Decimal128 })
  votingPrincipal!: Types.Decimal128;

  @Prop({
    immutable: true,
    max: 1,
    min: 0,
    required: true,
    type: SchemaTypes.Decimal128,
  })
  votingWeight!: Types.Decimal128;
}
export const RescheduleVoterSnapshotSchema = SchemaFactory.createForClass(
  RescheduleVoterSnapshot,
);

@Schema({ collection: 'reschedule_requests', timestamps: true })
export class RescheduleRequest extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('resreq'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true, type: String })
  loanId!: string;

  @Prop({ index: true, required: true, type: String })
  borrowerId!: string;

  @Prop({
    default: 'DRAFT',
    enum: RESCHEDULE_REQUEST_STATUSES,
    index: true,
    type: String,
  })
  status!: RescheduleRequestStatus;

  @Prop({ required: true, trim: true, type: String })
  reason!: string;

  @Prop({ required: true, type: Date })
  requestedFirstDueDate!: Date;

  @Prop({ default: 0, max: 3, min: 0, required: true, type: Number })
  additionalPeriods!: number;

  @Prop({ required: true, type: Number })
  startInstallmentNumber!: number;

  @Prop({ required: true, type: Number })
  unpaidPeriodCount!: number;

  @Prop({ required: true, type: Number })
  resultingPeriodCount!: number;

  @Prop({ required: true, type: [RescheduleScheduleItemSnapshotSchema] })
  currentScheduleSnapshot!: RescheduleScheduleItemSnapshot[];

  @Prop({ required: true, type: [RescheduleScheduleItemSnapshotSchema] })
  proposedScheduleSnapshot!: RescheduleScheduleItemSnapshot[];

  @Prop({ required: true, type: RescheduleOutstandingSnapshotSchema })
  outstandingSnapshot!: RescheduleOutstandingSnapshot;

  @Prop({ required: true, type: [RescheduleVoterSnapshotSchema] })
  eligibleVotersSnapshot!: RescheduleVoterSnapshot[];

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  totalVotingPrincipalSnapshot!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  annualInterestRateSnapshot!: Types.Decimal128;

  @Prop({ default: 'VND', required: true, type: String })
  currency!: string;

  @Prop({ index: true, required: true, type: String })
  proposalHash!: string;

  @Prop({ required: true, type: Date })
  snapshotAt!: Date;

  @Prop({ default: null, type: Date })
  votingStartedAt!: Date | null;

  @Prop({ default: null, index: true, type: Date })
  votingEndsAt!: Date | null;

  @Prop({ default: null, type: Date })
  resolvedAt!: Date | null;

  @Prop({ default: null, type: Date })
  approvedAt!: Date | null;

  @Prop({ default: null, type: Date })
  rejectedAt!: Date | null;

  @Prop({ default: null, type: String })
  fineractRequestId!: string | null;

  @Prop({ default: null, type: String })
  fineractStatus!: string | null;

  @Prop({ default: null, type: String })
  fineractError!: string | null;

  @Prop({ default: 0, min: 0, type: Number })
  applyAttemptCount!: number;

  @Prop({ default: null, index: true, type: Date })
  nextApplyAttemptAt!: Date | null;

  @Prop({ default: null, type: String })
  addendumId!: string | null;

  @Prop({ type: SchemaTypes.Mixed, default: undefined, select: false })
  addendum?: RescheduleAddendum;

  @Prop({ default: null, immutable: true, type: String })
  borrowerVerificationReference!: string | null;

  @Prop({ default: null, immutable: true, type: Date })
  borrowerConfirmedAt!: Date | null;

  @Prop({ default: null, immutable: true, type: String })
  borrowerConsentStatement!: string | null;

  @Prop({ default: null, immutable: true, type: String })
  borrowerConsentVersion!: string | null;
}

export const RescheduleRequestSchema = configureSchema(
  SchemaFactory.createForClass(RescheduleRequest),
);
RescheduleRequestSchema.index({ borrowerId: 1, createdAt: -1 });
RescheduleRequestSchema.index({ status: 1, votingEndsAt: 1 });
RescheduleRequestSchema.index(
  { loanId: 1 },
  {
    name: 'unique_open_reschedule_request_per_loan',
    partialFilterExpression: {
      status: { $in: OPEN_RESCHEDULE_REQUEST_STATUSES },
    },
    unique: true,
  },
);

RescheduleRequestSchema.index(
  { 'addendum.id': 1 },
  { unique: true, sparse: true },
);
RescheduleRequestSchema.index(
  { 'addendum.documentHash': 1 },
  { unique: true, sparse: true },
);
