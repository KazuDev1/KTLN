import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { PERMISSION_CODES } from '../database.enums';
import type { PermissionCode } from '../database.enums';
import { PublicDocument, configureSchema } from '../base/base.schema';

@Schema({ collection: 'permissions', timestamps: true })
export class PermissionDefinition extends PublicDocument {
  @Prop({ enum: PERMISSION_CODES, required: true, type: String, unique: true })
  code!: PermissionCode;

  @Prop({ required: true })
  description!: string;
}
export const PermissionDefinitionSchema = configureSchema(
  SchemaFactory.createForClass(PermissionDefinition),
);
