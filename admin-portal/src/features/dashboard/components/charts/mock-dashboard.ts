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

export const mockLoanVolumeData: LoanVolumeData[] = [
  { month: "Jan", volume: 45000000 },
  { month: "Feb", volume: 52000000 },
  { month: "Mar", volume: 49000000 },
  { month: "Apr", volume: 63000000 },
  { month: "May", volume: 58000000 },
  { month: "Jun", volume: 71000000 },
  { month: "Jul", volume: 85000000 },
  { month: "Aug", volume: 79000000 },
  { month: "Sep", volume: 92000000 },
  { month: "Oct", volume: 98000000 },
  { month: "Nov", volume: 110000000 },
  { month: "Dec", volume: 125000000 },
];

export const mockLoanStatusData: LoanStatusData[] = [
  { name: "Active", value: 340, color: "var(--info)" },
  { name: "Approved", value: 120, color: "var(--success)" },
  { name: "Pending", value: 85, color: "var(--muted-foreground)" },
  { name: "Overdue", value: 45, color: "var(--warning)" },
  { name: "Rejected", value: 25, color: "var(--destructive)" },
];

export const mockCashFlowData: CashFlowData[] = [
  { month: "Jan", disbursed: 45000000, repaid: 38000000 },
  { month: "Feb", disbursed: 52000000, repaid: 44000000 },
  { month: "Mar", disbursed: 49000000, repaid: 47000000 },
  { month: "Apr", disbursed: 63000000, repaid: 50000000 },
  { month: "May", disbursed: 58000000, repaid: 54000000 },
  { month: "Jun", disbursed: 71000000, repaid: 59000000 },
  { month: "Jul", disbursed: 85000000, repaid: 67000000 },
  { month: "Aug", disbursed: 79000000, repaid: 71000000 },
  { month: "Sep", disbursed: 92000000, repaid: 78000000 },
  { month: "Oct", disbursed: 98000000, repaid: 84000000 },
  { month: "Nov", disbursed: 110000000, repaid: 92000000 },
  { month: "Dec", disbursed: 125000000, repaid: 105000000 },
];

export const mockRiskDistributionData: RiskDistributionData[] = [
  { level: "Low", count: 280, color: "var(--success)" },
  { level: "Medium", count: 140, color: "var(--info)" },
  { level: "High", count: 65, color: "var(--warning)" },
  { level: "Critical", count: 18, color: "var(--destructive)" },
];
