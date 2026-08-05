import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { P2P_USER_STATUSES, P2P_ROLE_CODES, EKYC_STATUSES } from '../database.enums';
import type { P2pUserStatus, P2pRoleCode, EkycStatus } from '../database.enums';
import { PublicDocument, configureSchema } from '../base/base.schema';

@Schema({ collection: 'users', timestamps: true })
export class P2pUser extends PublicDocument {
  @Prop({ lowercase: true, trim: true, type: String })
  username!: string | null;

  @Prop({ required: true, trim: true })
  phoneNumber!: string;

  @Prop({
    lowercase: true,
    trim: true,
    type: String,
  })
  email!: string | null;

  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ default: null, type: Date })
  dateOfBirth!: Date | null;

  @Prop({ default: null, type: String })
  gender!: string | null;

  @Prop({
    default: 'PENDING_REGISTRATION',
    enum: P2P_USER_STATUSES,
    index: true,
    type: String,
  })
  status!: P2pUserStatus;

  @Prop({ default: 'BORROWER', enum: P2P_ROLE_CODES, type: String })
  primaryRole!: P2pRoleCode;

  @Prop({ default: [], enum: P2P_ROLE_CODES, type: [String] })
  roles!: P2pRoleCode[];

  @Prop({ default: false })
  phoneVerified!: boolean;

  @Prop({ default: false })
  emailVerified!: boolean;

  @Prop({ type: String })
  firebaseUid!: string | null;

  @Prop({ default: true })
  enabled!: boolean;

  @Prop({ type: String })
  keycloakUserId!: string | null;

  @Prop({ type: String })
  fineractClientId!: string | null;

  @Prop({ default: null, type: String })
  fineractAccountNo!: string | null;

  @Prop({ default: null, type: Date })
  fineractActivatedAt!: Date | null;

  @Prop({ default: null, type: String })
  fineractExternalId!: string | null;

  @Prop({ default: null, type: Number })
  fineractOfficeId!: number | null;

  @Prop({ default: null, type: String })
  fineractSavingsAccountId!: string | null;

  @Prop({ default: null, type: String })
  fineractSavingsProductId!: string | null;

  @Prop({ default: null, type: String })
  fineractStatus!: string | null;

  @Prop({
    default: 'NOT_STARTED',
    enum: EKYC_STATUSES,
    index: true,
    type: String,
  })
  ekycStatus!: EkycStatus;

  @Prop({ default: null, type: Date })
  lastLoginAt!: Date | null;

  @Prop({ default: null, select: false, type: String })
  transactionPinHash!: string | null;

  @Prop({ default: null, type: Date })
  deletedAt!: Date | null;

  @Prop({ default: 0 })
  version!: number;
}
export type P2pUserDocument = HydratedDocument<P2pUser>;
export const P2pUserSchema = configureSchema(
  SchemaFactory.createForClass(P2pUser),
);
P2pUserSchema.index({ createdAt: -1 });
P2pUserSchema.index(
  { phoneNumber: 1 },
  {
    partialFilterExpression: { phoneNumber: { $type: 'string' } },
    unique: true,
  },
);
P2pUserSchema.index(
  { email: 1 },
  {
    partialFilterExpression: { email: { $type: 'string' } },
    unique: true,
  },
);
P2pUserSchema.index(
  { username: 1 },
  {
    partialFilterExpression: { username: { $type: 'string' } },
    unique: true,
  },
);
P2pUserSchema.index(
  { firebaseUid: 1 },
  {
    partialFilterExpression: { firebaseUid: { $type: 'string' } },
    unique: true,
  },
);
P2pUserSchema.index(
  { keycloakUserId: 1 },
  {
    partialFilterExpression: { keycloakUserId: { $type: 'string' } },
    unique: true,
  },
);
P2pUserSchema.index(
  { fineractClientId: 1 },
  {
    partialFilterExpression: { fineractClientId: { $type: 'string' } },
    unique: true,
  },
);
