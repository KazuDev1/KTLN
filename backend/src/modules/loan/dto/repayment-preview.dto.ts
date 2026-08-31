import { ApiProperty } from '@nestjs/swagger';
import { CreateLoanDto } from './create-loan.dto';

/** Stateless preview input. It calculates a schedule without persisting a Loan. */
export class RepaymentPreviewRequestDto extends CreateLoanDto {}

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
  @ApiProperty({ required: false, nullable: true })
  draftId!: string | null;

  @ApiProperty()
  principal!: number;

  @ApiProperty({ description: 'Principal used by the core schedule' })
  totalPrincipal!: number;

  @ApiProperty()
  acceptedInterestRatePerPeriod!: number;

  @ApiProperty()
  annualInterestRate!: number;

  @ApiProperty()
  totalInterest!: number;

  @ApiProperty({ description: 'Platform service fee calculated by Fineract' })
  platformFee!: number;

  @ApiProperty({ description: 'All schedule fees calculated by Fineract' })
  totalFees!: number;

  @ApiProperty({
    description: 'Total cost including principal, interest and fees',
  })
  totalCost!: number;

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
