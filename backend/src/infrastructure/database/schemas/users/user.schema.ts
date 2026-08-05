import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { USER_STATUSES, ROLE_CODES, PERMISSION_CODES } from '../database.enums';
import type { UserStatus, RoleCode, PermissionCode } from '../database.enums';
import { PublicDocument, configureSchema } from '../base/base.schema';

@Schema({ collection: 'users', timestamps: true })
export class User extends PublicDocument {
  @Prop({
    lowercase: true,
    required: true,
    trim: true,
  })
  email!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, select: false })
  passwordHash!: string;

  @Prop({ default: 'ACTIVE', enum: USER_STATUSES, index: true, type: String })
  status!: UserStatus;

  @Prop({ default: [], enum: ROLE_CODES, type: [String] })
  roles!: RoleCode[];

  @Prop({ default: [], enum: PERMISSION_CODES, type: [String] })
  permissions!: PermissionCode[];
}
export type UserDocument = HydratedDocument<User>;
export const UserSchema = configureSchema(SchemaFactory.createForClass(User));

UserSchema.index(
  { email: 1 },
  {
    partialFilterExpression: { email: { $type: 'string' } },
    unique: true,
  },
);
