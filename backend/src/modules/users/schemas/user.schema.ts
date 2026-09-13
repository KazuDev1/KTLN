import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  CUSTOMER_ROLE_CODES,
  CUSTOMER_USER_STATUSES,
  EKYC_STATUSES,
} from '@infra/database/schemas/database.enums';
import type {
  CustomerRoleCode,
  CustomerUserStatus,
  EkycStatus,
} from '@infra/database/schemas/database.enums';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'users', timestamps: true })
export class User extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('usr'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ lowercase: true, trim: true, type: String })
  username!: string | null;

  @Prop({ required: true, trim: true })
  phoneNumber!: string;

  @Prop({ lowercase: true, trim: true, type: String })
  email!: string | null;

  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ default: null, type: Date })
  dateOfBirth!: Date | null;

  @Prop({ default: null, type: String })
  gender!: string | null;

  @Prop({
    default: 'PENDING_REGISTRATION',
    enum: CUSTOMER_USER_STATUSES,
    index: true,
    type: String,
  })
  status!: CustomerUserStatus;

  @Prop({ default: 'BORROWER', enum: CUSTOMER_ROLE_CODES, type: String })
  primaryRole!: CustomerRoleCode;

  @Prop({ default: [], enum: CUSTOMER_ROLE_CODES, type: [String] })
  roles!: CustomerRoleCode[];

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

  @Prop({ default: 0, type: Number })
  transactionPinFailedAttempts!: number;

  @Prop({ default: null, type: Date })
  transactionPinLockedUntil!: Date | null;

  @Prop({ default: null, type: Date })
  deletedAt!: Date | null;

  @Prop({ default: 0 })
  version!: number;

  @Prop({ default: 0, type: Number })
  securityVersion!: number;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = configureSchema(SchemaFactory.createForClass(User));

UserSchema.index({ createdAt: -1 });
UserSchema.index(
  { phoneNumber: 1 },
  {
    partialFilterExpression: { phoneNumber: { $type: 'string' } },
    unique: true,
  },
);
UserSchema.index(
  { email: 1 },
  { partialFilterExpression: { email: { $type: 'string' } }, unique: true },
);
UserSchema.index(
  { username: 1 },
  { partialFilterExpression: { username: { $type: 'string' } }, unique: true },
);
UserSchema.index(
  { firebaseUid: 1 },
  {
    partialFilterExpression: { firebaseUid: { $type: 'string' } },
    unique: true,
  },
);
UserSchema.index(
  { keycloakUserId: 1 },
  {
    partialFilterExpression: { keycloakUserId: { $type: 'string' } },
    unique: true,
  },
);
