import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { REGISTRATION_PROVISIONING_STATUSES } from '@infra/database/schemas/database.enums';
import type { RegistrationProvisioningStatus } from '@infra/database/schemas/database.enums';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import { generateCanonicalId } from '@common/utils/id-generator';

@Schema({ collection: 'registration_jobs', timestamps: true })
export class RegistrationJob extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('job'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({ required: true, unique: true })
  correlationId!: string;

  @Prop({ type: String })
  idempotencyKey!: string | null;

  @Prop({ required: true, unique: true })
  userId!: string;

  @Prop({
    default: 'STARTED',
    enum: REGISTRATION_PROVISIONING_STATUSES,
    index: true,
    type: String,
  })
  status!: RegistrationProvisioningStatus;

  @Prop({ default: null, type: String })
  keycloakUserId!: string | null;

  @Prop({ default: null, type: String })
  fineractClientId!: string | null;

  @Prop({ default: null, type: String })
  fineractSavingsAccountId!: string | null;

  @Prop({ default: 0 })
  attemptCount!: number;

  @Prop({ default: null, type: String })
  lastErrorCode!: string | null;

  @Prop({ default: false })
  compensationRequired!: boolean;
}
export const RegistrationJobSchema = configureSchema(
  SchemaFactory.createForClass(RegistrationJob),
);
RegistrationJobSchema.index(
  { idempotencyKey: 1 },
  {
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
    unique: true,
  },
);
