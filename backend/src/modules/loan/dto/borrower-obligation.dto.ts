import { ApiProperty } from '@nestjs/swagger';

/** Outstanding values; unknown historical components stay null, never inferred from penaltyAmount. */
export class BorrowerObligationDto {
  @ApiProperty({
    type: Number,
    description: 'Unpaid normal loan interest, including unpaid due interest.',
  })
  normalInterest!: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Overdue principal subset; null if not recorded in a historical snapshot.',
  })
  overduePrincipal!: number | null;
  @ApiProperty({
    type: Number,
    description:
      'Normal interest due and unpaid. Included in normalInterest, not added twice.',
  })
  unpaidDueInterest!: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Outstanding interest on overdue principal; null when the aggregate cannot be classified.',
  })
  overduePrincipalInterest!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Outstanding late interest on unpaid due interest; null when unknown.',
  })
  lateInterestOnUnpaidInterest!: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Other contract violation penalty. Not a synonym for overdue interest; null when unknown.',
  })
  violationPenalty!: number | null;
  @ApiProperty({
    type: Number,
    description:
      'Legacy/provider charge total with insufficient component evidence.',
  })
  unclassifiedOverdueCharges!: number;
  @ApiProperty({
    type: Number,
    description:
      'Outstanding charge aggregate. Includes unclassified amounts; excludes overdue principal and unpaid due interest.',
  })
  overdueChargeTotal!: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Overdue principal + unpaid due interest + outstanding overdue charges; null if the principal subset is unknown.',
  })
  totalOverdueObligation!: number | null;
  @ApiProperty({ enum: ['CLASSIFIED', 'UNCLASSIFIED'] })
  overdueComponentStatus!: 'CLASSIFIED' | 'UNCLASSIFIED';
  @ApiProperty({ enum: ['OUTSTANDING'] })
  componentBasis!: 'OUTSTANDING';
}
