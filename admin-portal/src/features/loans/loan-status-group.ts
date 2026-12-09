export const LOAN_STATUS_GROUPS = {
  APPLICATION: ["APPLICATION"],
  FUNDRAISING: ["FUNDING"],
  AWAITING_DISBURSEMENT: ["FUNDED"],
  REPAYING: ["ACTIVE"],
  OVERDUE: ["OVERDUE"],
  COMPLETED: ["COMPLETED"],
  STOPPED: ["STOPPED"],
} as const;

export type LoanStatusGroup = keyof typeof LOAN_STATUS_GROUPS;

export const LOAN_STATUS_GROUP_OPTIONS = Object.keys(LOAN_STATUS_GROUPS) as LoanStatusGroup[];

export function getLoanStatusGroup(status: string): LoanStatusGroup | undefined {
  return LOAN_STATUS_GROUP_OPTIONS.find((group) =>
    LOAN_STATUS_GROUPS[group].some((value) => value === status),
  );
}
