import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'smart_ca_connections', timestamps: true })
export class SmartCaConnection extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('sccon'),
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true, type: String, unique: true })
  userId!: string;

  @Prop({ default: null, type: String })
  providerSubject!: string | null;

  @Prop({ required: true, select: false, type: String })
  accessTokenEncrypted!: string;

  @Prop({ default: null, select: false, type: String })
  refreshTokenEncrypted!: string | null;

  @Prop({ index: true, required: true, type: Date })
  accessTokenExpiresAt!: Date;

  @Prop({ default: null, index: true, type: Date })
  refreshTokenExpiresAt!: Date | null;

  @Prop({ default: '', type: String })
  scope!: string;

  @Prop({ default: 'bearer', type: String })
  tokenType!: string;

  @Prop({ default: null, type: String })
  defaultCredentialId!: string | null;

  @Prop({ default: 'ACTIVE', enum: ['ACTIVE', 'REAUTH_REQUIRED'], index: true })
  status!: 'ACTIVE' | 'REAUTH_REQUIRED';

  @Prop({ required: true, type: Date })
  connectedAt!: Date;

  @Prop({ default: null, type: Date })
  refreshedAt!: Date | null;
}

export const SmartCaConnectionSchema = configureSchema(
  SchemaFactory.createForClass(SmartCaConnection),
);
