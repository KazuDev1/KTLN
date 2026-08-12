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
}
