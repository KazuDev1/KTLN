import { ApiProperty } from '@nestjs/swagger';

export class LoanEligibilityResponse {
  @ApiProperty({
    description: 'Whether the borrower is eligible to apply for a loan',
  })
  eligible!: boolean;

  @ApiProperty({
    description: 'List of reason codes if not eligible',
    example: [
      'NOT_BORROWER',
      'EKYC_NOT_VERIFIED',
      'TRANSACTION_PIN_NOT_CONFIGURED',
      'CREDIT_SCORE_TOO_LOW',
      'RISK_DATA_UNAVAILABLE',
    ],
    type: [String],
  })
  reasons!: string[];

  @ApiProperty({ required: false })
  creditScore?: number;

  @ApiProperty({ required: false, nullable: true })
  scoreBand?: string | null;

  @ApiProperty({ required: false })
  maxLoanAmount?: number;

  @ApiProperty({ required: false })
  totalBorrowingLimit?: number;

  @ApiProperty({ required: false })
  outstandingExposure?: number;

  @ApiProperty({ required: false })
  reservedExposure?: number;

  @ApiProperty({ required: false })
  usedExposure?: number;

  @ApiProperty({ required: false })
  availableBorrowingLimit?: number;

  @ApiProperty({ required: false })
  activeLoanCount?: number;

  @ApiProperty({ required: false })
  maxConcurrentLoans?: number;

  @ApiProperty({ required: false })
  canBorrow?: boolean;

  @ApiProperty({ required: false, nullable: true })
  blockedReason?: string | null;
}
