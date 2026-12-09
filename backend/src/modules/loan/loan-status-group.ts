import type { LoanStatus } from '@infra/database/schemas/database.enums';

export const LOAN_STATUS_GROUPS = {
  APPLICATION: ['APPLICATION'],
  FUNDRAISING: ['FUNDING'],
  AWAITING_DISBURSEMENT: ['FUNDED'],
  REPAYING: ['ACTIVE'],
  OVERDUE: ['OVERDUE'],
  COMPLETED: ['COMPLETED'],
  STOPPED: ['STOPPED'],
} as const satisfies Record<string, readonly LoanStatus[]>;

export type LoanStatusGroup = keyof typeof LOAN_STATUS_GROUPS;
