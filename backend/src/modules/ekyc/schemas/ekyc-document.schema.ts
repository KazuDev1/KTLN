import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { EKYC_DOCUMENT_SIDES } from '@infra/database/schemas/database.enums';
import type { EkycDocumentSide } from '@infra/database/schemas/database.enums';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'ekyc_documents', timestamps: true })
export class EkycDocument extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('edoc'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true })
  sessionId!: string;

  @Prop({ enum: EKYC_DOCUMENT_SIDES, required: true, type: String })
  side!: EkycDocumentSide;

  @Prop({ required: true })
  storageReference!: string;

  @Prop({ default: null, type: String })
  checksum!: string | null;

  @Prop({ default: null, type: String })
  contentType!: string | null;

  @Prop({ default: null, type: Number })
  fileSize!: number | null;
}
export const EkycDocumentSchema = configureSchema(
  SchemaFactory.createForClass(EkycDocument),
);
EkycDocumentSchema.index({ sessionId: 1, side: 1 }, { unique: true });
