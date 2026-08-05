export const Role = {
  ACCOUNTANT: 'ACCOUNTANT',
  ADMIN: 'ADMIN',
  EMPLOYEE: 'EMPLOYEE',
  HR: 'HR',
  MANAGER: 'MANAGER',
  SUPER_ADMIN: 'SUPER_ADMIN',
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export const P2pRole = {
  ADMIN: 'ADMIN',
  AUDITOR: 'AUDITOR',
  BORROWER: 'BORROWER',
  INVESTOR: 'INVESTOR',
  LENDER: 'LENDER',
  SUPPORT: 'SUPPORT',
} as const;

export type P2pRole = (typeof P2pRole)[keyof typeof P2pRole];
export type AuthorizationRole = Role | P2pRole;
