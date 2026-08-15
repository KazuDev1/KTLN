export const Role = {
  ADMIN: 'ADMIN',
  EMPLOYEE: 'EMPLOYEE',
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export const P2pRole = {
  BORROWER: 'BORROWER',
  INVESTOR: 'INVESTOR',
  LENDER: 'LENDER',
} as const;

export type P2pRole = (typeof P2pRole)[keyof typeof P2pRole];
export type AuthorizationRole = Role | P2pRole;
