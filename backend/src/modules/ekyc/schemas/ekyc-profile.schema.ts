import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { EKYC_STATUSES } from '@infra/database/schemas/database.enums';
import type { EkycStatus } from '@infra/database/schemas/database.enums';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'ekyc_profiles', timestamps: true })
export class EkycProfile extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('ekyc'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({
    default: () => generateCanonicalId('ekyc'),
    required: true,
    unique: true,
  })
  publicId!: string;

  @Prop({ required: true, unique: true })
  userId!: string;

  @Prop({ required: true })
  provider!: string;

  @Prop({ type: String })
  providerSessionId!: string | null;

  @Prop({ default: null, type: String })
  providerReferenceId!: string | null;

  @Prop({
    default: 'NOT_STARTED',
    enum: EKYC_STATUSES,
    index: true,
    type: String,
  })
  status!: EkycStatus;

  @Prop({ default: null, type: String })
  documentType!: string | null;

  @Prop({ default: null, type: String })
  citizenIdMasked!: string | null;

  @Prop({ default: null, select: false, type: String })
  citizenIdHash!: string | null;

  @Prop({ default: null, type: String })
  fullName!: string | null;

  @Prop({ default: null, type: Date })
  dateOfBirth!: Date | null;

  @Prop({ default: null, type: String })
  gender!: string | null;

  @Prop({ default: null, type: String })
  nationality!: string | null;

  @Prop({ default: null, type: String })
  permanentAddress!: string | null;

  @Prop({ default: null, type: String })
  currentAddress!: string | null;

  @Prop({ default: null, type: Date })
  issueDate!: Date | null;

  @Prop({ default: null, type: String })
  issuePlace!: string | null;

  @Prop({ default: null, type: Date })
  expiryDate!: Date | null;

  @Prop({ default: null, type: Boolean })
  livenessResult!: boolean | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  faceMatchScore!: Types.Decimal128 | null;

  @Prop({ default: null, type: String })
  rejectionCode!: string | null;

  @Prop({ default: null, type: String })
  rejectionReason!: string | null;

  @Prop({ default: null, index: true, type: String })
  reviewerId!: string | null;

  @Prop({ default: null, type: String })
  updateRequestReason!: string | null;

  @Prop({ default: null, type: Date })
  submittedAt!: Date | null;

  @Prop({ default: null, type: Date })
  reviewedAt!: Date | null;

  @Prop({ default: null, type: Date })
  approvedAt!: Date | null;

  @Prop({ default: null, type: Date })
  expiredAt!: Date | null;

  @Prop({ default: null, type: Date })
  consentAcceptedAt!: Date | null;

  @Prop({ default: 0 })
  retryCount!: number;

  @Prop({ default: 0 })
  version!: number;
}
export const EkycProfileSchema = configureSchema(
  SchemaFactory.createForClass(EkycProfile),
);
EkycProfileSchema.index(
  { providerSessionId: 1 },
  {
    partialFilterExpression: { providerSessionId: { $type: 'string' } },
    unique: true,
  },
);
