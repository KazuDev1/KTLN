import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ROLE_CODES, PERMISSION_CODES } from '../database.enums';
import type { RoleCode, PermissionCode } from '../database.enums';
import { PublicDocument, configureSchema } from '../base/base.schema';

@Schema({ collection: 'roles', timestamps: true })
export class RoleDefinition extends PublicDocument {
  @Prop({ enum: ROLE_CODES, required: true, type: String, unique: true })
  code!: RoleCode;

  @Prop({ required: true })
  description!: string;

  @Prop({ default: [], enum: PERMISSION_CODES, type: [String] })
  permissions!: PermissionCode[];
}
export const RoleDefinitionSchema = configureSchema(
  SchemaFactory.createForClass(RoleDefinition),
);
