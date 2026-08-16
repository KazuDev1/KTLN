export interface LoanVolumeData {
  month: string;
  volume: number;
}

export interface LoanStatusData {
  name: string;
  value: number;
  color: string;
}

export interface CashFlowData {
  month: string;
  disbursed: number;
  repaid: number;
}

export interface RiskDistributionData {
  level: string;
  count: number;
  color: string;
}

// Kept as typed empty defaults until the dashboard is connected to real
// operational aggregates. The portal must never render invented analytics.
export const mockLoanVolumeData: LoanVolumeData[] = [];
export const mockLoanStatusData: LoanStatusData[] = [];
export const mockCashFlowData: CashFlowData[] = [];
export const mockRiskDistributionData: RiskDistributionData[] = [];
