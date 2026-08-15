import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import {
  STAFF_ROLES,
  STAFF_STATUSES,
  type StaffRole,
  type StaffStatus,
} from '../constants/staff.constants';

@Schema({ collection: 'staff_users', timestamps: true })
export class StaffUser extends PublicDocument {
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

  @Prop({ default: null, type: Date })
  lastLoginAt!: Date | null;
}

export const StaffUserSchema = configureSchema(
  SchemaFactory.createForClass(StaffUser),
);
