import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes } from 'mongoose';

import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

export const LOAN_SUPPORTING_DOCUMENT_TYPES = [
  'PURPOSE_SUPPORTING_DOCUMENT',
] as const;
export type LoanSupportingDocumentType =
  (typeof LOAN_SUPPORTING_DOCUMENT_TYPES)[number];

export const LOAN_SUPPORTING_DOCUMENT_STATUSES = [
  'UPLOADED',
  'DELETED',
] as const;
export type LoanSupportingDocumentStatus =
  (typeof LOAN_SUPPORTING_DOCUMENT_STATUSES)[number];

@Schema({ collection: 'loan_supporting_documents', timestamps: true })
export class LoanSupportingDocument extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('ldoc'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true, type: String })
  loanId!: string;

  @Prop({ index: true, required: true, type: String })
  borrowerId!: string;

  @Prop({
    enum: LOAN_SUPPORTING_DOCUMENT_TYPES,
    required: true,
    type: String,
  })
  documentType!: LoanSupportingDocumentType;

  @Prop({ required: true, type: String })
  originalFileName!: string;

  @Prop({ required: true, type: String })
  mimeType!: string;

  @Prop({ required: true, type: Number })
  sizeBytes!: number;

  @Prop({ required: true, type: String })
  storageBucket!: string;

  @Prop({ required: true, type: String })
  storageObjectKey!: string;

  @Prop({ index: true, required: true, type: String })
  sha256!: string;

  @Prop({
    enum: LOAN_SUPPORTING_DOCUMENT_STATUSES,
    index: true,
    required: true,
    type: String,
  })
  status!: LoanSupportingDocumentStatus;

  @Prop({ default: null, type: SchemaTypes.Date })
  uploadedAt!: Date | null;

  @Prop({ default: null, type: SchemaTypes.Date })
  deletedAt!: Date | null;
}

export const LoanSupportingDocumentSchema = configureSchema(
  SchemaFactory.createForClass(LoanSupportingDocument),
);

LoanSupportingDocumentSchema.index({ loanId: 1, borrowerId: 1, status: 1 });
LoanSupportingDocumentSchema.index(
  { loanId: 1, borrowerId: 1, sha256: 1 },
  {
    partialFilterExpression: { status: 'UPLOADED' },
    unique: true,
  },
);
