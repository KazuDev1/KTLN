import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes } from 'mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'reschedule_addenda', timestamps: true })
export class RescheduleAddendum extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('resadd'),
    required: true,
    unique: true,
  })
  id!: string;
  @Prop({ immutable: true, required: true, unique: true }) requestId!: string;
  @Prop({ immutable: true, required: true, index: true }) loanId!: string;
  @Prop({ immutable: true, required: true }) version!: string;
  @Prop({ immutable: true, required: true }) proposalHash!: string;
  @Prop({ immutable: true, required: true, unique: true })
  documentHash!: string;
  @Prop({ immutable: true, required: true, type: SchemaTypes.Mixed })
  contentSnapshot!: Record<string, unknown>;
  @Prop({ immutable: true, required: true, type: Date }) generatedAt!: Date;
}

export const RescheduleAddendumSchema = configureSchema(
  SchemaFactory.createForClass(RescheduleAddendum),
);
