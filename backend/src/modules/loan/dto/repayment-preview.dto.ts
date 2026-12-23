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

export class OverdueChargePreviewDto {
  @ApiProperty()
  daysLate!: number;

  @ApiProperty()
  overduePrincipalInterest!: number;

  @ApiProperty()
  lateInterestOnUnpaidInterest!: number;

  @ApiProperty()
  capped!: boolean;
}

export class OverdueInstallmentPreviewDto {
  @ApiProperty()
  installmentNumber!: number;

  @ApiProperty({ type: [OverdueChargePreviewDto] })
  charges!: OverdueChargePreviewDto[];
}

export class OverduePreviewDto {
  @ApiProperty()
  penaltyEnabled!: boolean;

  @ApiProperty()
  gracePeriodDays!: number;

  @ApiProperty({
    enum: ['INSTALLMENT_REMAINING', 'LOAN_PRINCIPAL_OUTSTANDING'],
  })
  penaltyBase!: 'INSTALLMENT_REMAINING' | 'LOAN_PRINCIPAL_OUTSTANDING';

  @ApiProperty({ type: [OverdueInstallmentPreviewDto] })
  installments!: OverdueInstallmentPreviewDto[];
}

export class RepaymentPreviewResponse {
  @ApiProperty({ required: false, type: OverduePreviewDto })
  overduePreview?: OverduePreviewDto;

  @ApiProperty()
  earlySettlementPolicy?: import('../early-settlement.policy').EarlySettlementPolicy;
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

  @ApiProperty()
  grossPrincipal!: number;

  @ApiProperty()
  netDisbursementAmount!: number;

  @ApiProperty({ description: 'Backend policy snapshot used for this preview' })
  platformFeeBreakdown!: {
    policyVersion: number;
    tierId: string;
    percentageRate: number;
    percentageAmount: number;
    fixedAmount: number;
    minFee: number | null;
    maxFee: number | null;
  };

  @ApiProperty({
    description: 'Immutable policy values used to determine the fee',
  })
  platformFeeSnapshot!: {
    policyVersion: number;
    tierId: string;
    percentageRate: number;
    percentageAmount: number;
    fixedAmount: number;
    minFee: number | null;
    maxFee: number | null;
    platformFee: number;
    grossPrincipal: number;
    netDisbursementAmount: number;
  };

  @ApiProperty({
    description: 'Expected repayments exclude the upfront platform fee',
  })
  expectedTotalRepayment!: number;

  @ApiProperty()
  expectedInterest!: number;

  @ApiProperty({ description: 'All schedule fees calculated by Fineract' })
  totalFees!: number;

  @ApiProperty({
    description: 'Fineract schedule fees excluding the upfront platform fee',
  })
  otherScheduleFees!: number;

  @ApiProperty({
    description: 'Total cost excluding principal: interest plus all fees',
  })
  totalCost!: number;

  @ApiProperty()
  totalRepayment!: number;

  @ApiProperty({
    description: 'Number of repayment installments, not the loan term.',
  })
  numberOfRepayments!: number;

  @ApiProperty({
    required: false,
    description: 'Loan term in months, determining maturity.',
  })
  termMonths?: number;

  @ApiProperty({
    required: false,
    description:
      'Repayment installment interval unit; distinct from the loan term/maturity.',
  })
  repaymentFrequencyType?: string;

  @ApiProperty({ required: false })
  interestCalculationMethod?: string;

  @ApiProperty({ type: [RepaymentPreviewInstallmentDto] })
  installments!: RepaymentPreviewInstallmentDto[];

  @ApiProperty({
    description: 'Cryptographic hash representing the canonical schedule',
  })
  previewFingerprint!: string;

  @ApiProperty({
    required: false,
    description: 'Stateless variant accepted for application submission',
  })
  statelessPreviewFingerprint?: string;
}
