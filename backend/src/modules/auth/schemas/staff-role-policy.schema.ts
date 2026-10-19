import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Permission } from '@common/constants/permission.constant';
import {
  STAFF_ROLES,
  type StaffRole,
} from '@modules/staff/constants/staff.constants';

// Separate from customer roles and the legacy, inactive roles catalog.
@Schema({
  collection: 'staff_role_policies',
  timestamps: true,
  autoCreate: false,
  autoIndex: false,
})
export class StaffRolePolicy {
  @Prop({ type: String, enum: STAFF_ROLES })
  _id!: StaffRole;

  @Prop({ type: [String], enum: Object.values(Permission), required: true })
  permissions!: Permission[];

  @Prop({ type: Number, required: true })
  revision!: number;

  @Prop({ type: String, required: true })
  updatedBy!: string;

  @Prop({ type: Number, default: 0 })
  authorizationSerial!: number;
}
export const StaffRolePolicySchema =
  SchemaFactory.createForClass(StaffRolePolicy);
