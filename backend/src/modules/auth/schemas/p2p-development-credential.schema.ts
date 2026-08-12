import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { configureSchema } from '@infra/database/schemas/base/base.schema';

@Schema({ collection: 'development_credentials', timestamps: true })
export class P2pDevelopmentCredential {
  @Prop({ required: true, unique: true })
  userId!: string;

  @Prop({ required: true, select: false })
  passwordHash!: string;

  createdAt!: Date;
  updatedAt!: Date;
}
export const P2pDevelopmentCredentialSchema = configureSchema(
  SchemaFactory.createForClass(P2pDevelopmentCredential),
);
