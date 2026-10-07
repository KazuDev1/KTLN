import { ApiProperty } from '@nestjs/swagger';

export class StaffDashboardAttentionDto {
  @ApiProperty({ description: 'Number of loans waiting for review' })
  pendingReview!: number;

  @ApiProperty({ description: 'Number of eKYC profiles waiting for approval' })
  pendingEkyc!: number;

  @ApiProperty({ description: 'Number of loans with high AI risk score' })
  highRisk!: number;
}

export class LoanTrendDto {
  @ApiProperty({ description: 'Date string (YYYY-MM-DD)' })
  date!: string;

  @ApiProperty({ description: 'Count of loans created' })
  count!: number;
}

export class AiRiskDistributionDto {
  @ApiProperty({ description: 'AI risk level (LOW, MEDIUM, HIGH)' })
  riskLevel!: string;

  @ApiProperty({ description: 'Count of loans' })
  count!: number;
}

export class LoanStatusDistributionDto {
  @ApiProperty({ description: 'Loan status' })
  status!: string;

  @ApiProperty({ description: 'Count of loans' })
  count!: number;
}

export class StaffDashboardResponseDto {
  lifecycle!: Record<string, number>;
  defaultedLoans!: number;
  @ApiProperty({ description: 'Total number of borrowers' })
  totalBorrowers!: number;

  @ApiProperty({ description: 'Total number of investors' })
  totalInvestors!: number;

  @ApiProperty({ description: 'Number of loans in review status' })
  pendingReviewLoans!: number;

  @ApiProperty({ description: 'Number of active loans' })
  activeLoans!: number;

  @ApiProperty({ description: 'Items requiring attention' })
  attention!: StaffDashboardAttentionDto;

  @ApiProperty({
    description: 'Historical loan creation trend',
    type: [LoanTrendDto],
    required: false,
  })
  loanTrend?: LoanTrendDto[];

  @ApiProperty({
    description: 'AI risk distribution',
    type: [AiRiskDistributionDto],
    required: false,
  })
  aiRiskDistribution?: AiRiskDistributionDto[];

  @ApiProperty({
    description: 'Loan status distribution',
    type: [LoanStatusDistributionDto],
    required: false,
  })
  loanStatusDistribution?: LoanStatusDistributionDto[];
}
