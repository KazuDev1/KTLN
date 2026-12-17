import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';

import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

/** Immutable electronic acceptance evidence for one investor participation. */
@Schema({ collection: 'investor_acceptances', timestamps: true })
export class InvestorAcceptance extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('accept'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ index: true, required: true, unique: true, type: String })
  investmentId!: string;

  @Prop({ index: true, required: true, type: String })
  investorId!: string;

  @Prop({ index: true, required: true, type: String })
  loanId!: string;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  amount!: Types.Decimal128;

  @Prop({ required: true, type: String })
  loanOfferId!: string;

  @Prop({ required: true, min: 1, type: Number })
  loanOfferVersion!: number;

  @Prop({ required: true, type: String })
  loanOfferHash!: string;

  @Prop({ required: true, type: Date })
  acceptedAt!: Date;

  @Prop({
    default: 'SMART_OTP',
    enum: ['SMART_OTP', 'AUTO_INVEST_MANDATE'],
    type: String,
  })
  verificationMethod!: 'SMART_OTP' | 'AUTO_INVEST_MANDATE';

  /** Opaque Smart OTP audit correlation only; raw OTP/secret values are never persisted. */
  @Prop({ default: null, type: String })
  verificationReference!: string | null;

  @Prop({
    default: 'HANDWRITTEN',
    enum: ['HANDWRITTEN', 'SMART_CA', 'AUTO_INVEST_MANDATE'],
    type: String,
  })
  signatureMethod!: 'HANDWRITTEN' | 'SMART_CA' | 'AUTO_INVEST_MANDATE';

  @Prop({ default: null, type: String })
  smartCaTransactionId?: string | null;

  @Prop({ default: null, type: String })
  smartCaProviderTransactionId?: string | null;

  @Prop({ default: null, type: String })
  signatureHash!: string | null;

  /** Private MinIO reference; never returned as a public URL. */
  @Prop({ default: null, type: String })
  signatureObjectKey!: string | null;

  @Prop({ default: null, type: Date })
  signedAt!: Date | null;

  @Prop({ required: true, type: String })
  acceptanceHash!: string;
}

export const InvestorAcceptanceSchema = configureSchema(
  SchemaFactory.createForClass(InvestorAcceptance),
);
InvestorAcceptanceSchema.index({ loanId: 1, acceptedAt: 1 });
InvestorAcceptanceSchema.index({ investorId: 1, loanId: 1, acceptedAt: 1 });
