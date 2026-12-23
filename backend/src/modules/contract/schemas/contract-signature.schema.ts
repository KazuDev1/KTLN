import { Schema, Prop, SchemaFactory } from '@nestjs/mongoose';
@Schema({ collection: 'contract_signatures', timestamps: true })
export class ContractSignature {
  @Prop({ required: true, unique: true }) id!: string;
  @Prop({ required: true }) contractId!: string;
  @Prop({ required: true }) loanId!: string;
  @Prop({ required: true }) version!: number;
  @Prop({ required: true }) documentHash!: string;
  @Prop({ required: true }) userId!: string;
  @Prop({ required: true }) signedAt!: Date;
  @Prop({ required: true, type: String }) signatureMethod!:
    'HANDWRITTEN' | 'SMART_CA';
  @Prop({ required: true }) signatureHash!: string;
  @Prop() signatureObjectKey?: string;
  @Prop() transactionId?: string;
  @Prop() verificationReference?: string;
}
export const ContractSignatureSchema =
  SchemaFactory.createForClass(ContractSignature);
ContractSignatureSchema.index({ contractId: 1, userId: 1 }, { unique: true });
ContractSignatureSchema.index(
  { transactionId: 1 },
  { unique: true, sparse: true },
);
