import { ApiProperty } from '@nestjs/swagger';

export class StaffDashboardAttentionDto {
  @ApiProperty({ description: 'Number of loans waiting for review' })
  pendingReview!: number;

  @ApiProperty({ description: 'Number of eKYC profiles waiting for approval' })
  pendingEkyc!: number;

  @ApiProperty({ description: 'Number of loans with high AI risk score' })
  highRisk!: number;
}

export class StaffDashboardResponseDto {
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
}
