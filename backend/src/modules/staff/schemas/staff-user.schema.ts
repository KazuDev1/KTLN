import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';
import {
  STAFF_ROLES,
  STAFF_STATUSES,
  type StaffRole,
  type StaffStatus,
} from '../constants/staff.constants';

@Schema({ collection: 'staff_users', timestamps: true })
export class StaffUser extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('stf'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ required: true, lowercase: true, trim: true, unique: true })
  email!: string;

  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ required: true, select: false })
  passwordHash!: string;

  @Prop({ default: 'EMPLOYEE', enum: STAFF_ROLES, type: String })
  role!: StaffRole;

  @Prop({ default: 'ACTIVE', enum: STAFF_STATUSES, index: true, type: String })
  status!: StaffStatus;

  /** Incremented transactionally to serialize concurrent last-admin changes. */
  @Prop({ default: 0, select: false, type: Number })
  adminSafetyVersion!: number;

  @Prop({ default: null, type: Date })
  lastLoginAt!: Date | null;
}

export const StaffUserSchema = configureSchema(
  SchemaFactory.createForClass(StaffUser),
);
