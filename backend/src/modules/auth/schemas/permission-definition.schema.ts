import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { PERMISSION_CODES } from '@infra/database/schemas/database.enums';
import type { PermissionCode } from '@infra/database/schemas/database.enums';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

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
