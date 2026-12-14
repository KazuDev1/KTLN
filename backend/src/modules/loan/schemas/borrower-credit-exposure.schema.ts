import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';

@Schema({ _id: false })
export class BorrowerCreditExposureReservation {
  @Prop({ required: true, type: String })
  loanId!: string;

  @Prop({ required: true, min: 0, type: Number })
  principal!: number;
}

export const BorrowerCreditExposureReservationSchema =
  SchemaFactory.createForClass(BorrowerCreditExposureReservation);

@Schema({ collection: 'borrower_credit_exposures', timestamps: true })
export class BorrowerCreditExposure extends PublicDocument {
  @Prop({ index: true, required: true, type: String, unique: true })
  borrowerId!: string;

  /** Atomic reservations for submitted, un-disbursed loan applications. */
  @Prop({
    default: [],
    type: [BorrowerCreditExposureReservationSchema],
  })
  reservations!: BorrowerCreditExposureReservation[];
}

export const BorrowerCreditExposureSchema = SchemaFactory.createForClass(
  BorrowerCreditExposure,
);
configureSchema(BorrowerCreditExposureSchema);
