export const OVERDUE_REPAYMENT_STATUSES = [
  'OVERDUE',
  'DELINQUENT',
  'SERIOUS_DELINQUENT',
  'CRITICAL',
  'DEFAULTED',
] as const;

export type OverdueRepaymentStatus =
  (typeof OVERDUE_REPAYMENT_STATUSES)[number];

export interface OverdueTierRule {
  id: string;
  minOverdueDays: number;
  maxOverdueDays: number | null;
  creditScorePenalty: number;
  allowNewLoan: boolean;
  resultingStatus: OverdueRepaymentStatus;
}

/** Rates are annual decimal fractions; 0.1 means 10% per year. */
export interface OverdueConfiguration {
  /** Monotonically increasing admin policy revision. */
  revision: number;
  tierRuleVersion: string;
  legalPolicyVersion: string;
  /** Controls overdue tier/status transitions; DPD remains observable. */
  enabled: boolean;
  /** Legacy switch: controls new overdue interest accruals. Existing posted charges are preserved. */
  penaltyEnabled: boolean;
  tiers: OverdueTierRule[];
  overduePrincipalRateMultiplier: number;
  lateInterestAnnualRate: number;
  /** Percentage of the original overdue base; 100 means one full base. */
  maxOverdueChargePercent: number | null;
  maxOverdueChargeAmount: number | null;
  gracePeriodDays: number;
  /** Absolute overdue day (including grace) derived as gracePeriodDays + 1. */
  penaltyStartAfterDays: number;
  /** Derived from the minOverdueDays of the DEFAULTED tier. */
  defaultAfterDays: number;
  /** Legacy key: principal base used by the overdue interest formula. */
  penaltyBase: 'INSTALLMENT_REMAINING' | 'LOAN_PRINCIPAL_OUTSTANDING';
  /** Policy switches applied after the one-time default snapshot. */
  stopNormalInterestAtDefault: boolean;
  /** Legacy key: stop new overdue interest at internal default. */
  stopPenaltyAtDefault: boolean;
}

export const DEFAULT_OVERDUE_CONFIGURATION: OverdueConfiguration = {
  revision: 1,
  tierRuleVersion: 'overdue-v1',
  legalPolicyVersion: 'lending-simulation-v1',
  enabled: true,
  penaltyEnabled: true,
  tiers: [
    {
      id: 'tier-1',
      minOverdueDays: 1,
      maxOverdueDays: 5,
      creditScorePenalty: -5,
      allowNewLoan: true,
      resultingStatus: 'OVERDUE',
    },
    {
      id: 'tier-2',
      minOverdueDays: 6,
      maxOverdueDays: 30,
      creditScorePenalty: -15,
      allowNewLoan: true,
      resultingStatus: 'DELINQUENT',
    },
    {
      id: 'tier-3',
      minOverdueDays: 31,
      maxOverdueDays: 60,
      creditScorePenalty: -30,
      allowNewLoan: true,
      resultingStatus: 'SERIOUS_DELINQUENT',
    },
    {
      id: 'tier-4',
      minOverdueDays: 61,
      maxOverdueDays: 90,
      creditScorePenalty: -50,
      allowNewLoan: true,
      resultingStatus: 'CRITICAL',
    },
    {
      id: 'tier-5',
      minOverdueDays: 91,
      maxOverdueDays: null,
      creditScorePenalty: -100,
      allowNewLoan: false,
      resultingStatus: 'DEFAULTED',
    },
  ],
  overduePrincipalRateMultiplier: 1.5,
  lateInterestAnnualRate: 0.1,
  maxOverdueChargePercent: 100,
  maxOverdueChargeAmount: null,
  gracePeriodDays: 0,
  penaltyStartAfterDays: 1,
  defaultAfterDays: 91,
  penaltyBase: 'INSTALLMENT_REMAINING',
  stopNormalInterestAtDefault: true,
  stopPenaltyAtDefault: true,
};
