import { ApiProperty } from '@nestjs/swagger';

export class RepaymentPreviewInstallmentDto {
  @ApiProperty()
  installmentNumber!: number;

  @ApiProperty()
  dueDate!: Date;

  @ApiProperty()
  principal!: number;

  @ApiProperty()
  interest!: number;

  @ApiProperty()
  total!: number;
}

export class RepaymentPreviewResponse {
  @ApiProperty()
  draftId!: string;

  @ApiProperty()
  principal!: number;

  @ApiProperty()
  acceptedInterestRatePerPeriod!: number;

  @ApiProperty()
  annualInterestRate!: number;

  @ApiProperty()
  totalInterest!: number;

  @ApiProperty()
  totalRepayment!: number;

  @ApiProperty()
  numberOfRepayments!: number;

  @ApiProperty({ required: false })
  termMonths?: number;

  @ApiProperty({ required: false })
  repaymentFrequencyType?: string;

  @ApiProperty({ required: false })
  interestCalculationMethod?: string;

  @ApiProperty({ type: [RepaymentPreviewInstallmentDto] })
  installments!: RepaymentPreviewInstallmentDto[];

  @ApiProperty({
    description: 'Cryptographic hash representing the canonical schedule',
  })
  previewFingerprint!: string;
}
