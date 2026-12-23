export const ROLE_CODES = ['ADMIN', 'EMPLOYEE'] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

export const PERMISSION_CODES = [
  'SYSTEM_CONFIG_MANAGE',
  'USER_CREATE',
  'USER_MANAGE',
  'USER_READ',
  'USER_UPDATE',
] as const;
export type PermissionCode = (typeof PERMISSION_CODES)[number];

export const CUSTOMER_USER_STATUSES = [
  'PENDING_REGISTRATION',
  'ACTIVE',
  'SUSPENDED',
  'LOCKED',
  'DISABLED',
] as const;
export type CustomerUserStatus = (typeof CUSTOMER_USER_STATUSES)[number];

export const P2P_ROLE_CODES = ['BORROWER', 'INVESTOR', 'LENDER'] as const;
export type P2pRoleCode = (typeof P2P_ROLE_CODES)[number];

export const CUSTOMER_ROLE_CODES = ['BORROWER', 'INVESTOR'] as const;
export type CustomerRoleCode = (typeof CUSTOMER_ROLE_CODES)[number];

export const EMPLOYMENT_STATUSES = [
  'EMPLOYED',
  'SELF_EMPLOYED',
  'UNEMPLOYED',
  'RETIRED',
  'STUDENT',
  'OTHER',
] as const;
export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number];

export const RISK_TOLERANCES = [
  'CONSERVATIVE',
  'MODERATE',
  'AGGRESSIVE',
] as const;
export type RiskTolerance = (typeof RISK_TOLERANCES)[number];

export const INVESTMENT_TIERS = ['BASIC', 'STANDARD', 'PREMIUM'] as const;
export type InvestmentTier = (typeof INVESTMENT_TIERS)[number];

export const LOAN_STATUSES = [
  'APPLICATION',
  'FUNDING',
  'FUNDED',
  'ACTIVE',
  'OVERDUE',
  'COMPLETED',
  'STOPPED',
] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

export const LOAN_APPLICATION_STEPS = [
  'DRAFT',
  'SIGNATURE',
  'CONFIRMATION',
  'RECEIVED',
  'REVIEW',
] as const;
export type LoanApplicationStep = (typeof LOAN_APPLICATION_STEPS)[number];

export const INVESTMENT_STATUSES = [
  'CONFIRMED',
  'ACTIVE',
  'COMPLETED',
  'TRANSFERRED',
  'CANCELLED',
] as const;
export type InvestmentStatus = (typeof INVESTMENT_STATUSES)[number];

export const INVESTMENT_FUNDING_STATES = [
  'PENDING',
  'CONFIRMED',
  'FAILED',
] as const;
export type InvestmentFundingState = (typeof INVESTMENT_FUNDING_STATES)[number];

export const INVESTMENT_REFUND_STATES = [
  'NONE',
  'PENDING',
  'RECONCILIATION_REQUIRED',
  'REFUNDED',
] as const;
export type InvestmentRefundState = (typeof INVESTMENT_REFUND_STATES)[number];

export const CONTRACT_TYPES = ['LOAN', 'INVESTMENT'] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];
export const CONTRACT_STATUSES = [
  'PENDING',
  'ACTIVE',
  'COMPLETED',
  'CANCELLED',
] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export const PAYMENT_TYPES = [
  'REPAYMENT',
  'INVESTMENT_FUNDING',
  'INVESTOR_RETURN',
  'PENALTY',
  'SETTLEMENT',
] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];
export const PAYMENT_STATUSES = [
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'REVERSED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const EKYC_STATUSES = [
  'NOT_STARTED',
  'SUBMITTED',
  'APPROVED',
  'REJECTED',
] as const;
export type EkycStatus = (typeof EKYC_STATUSES)[number];

export const EKYC_DOCUMENT_SIDES = ['FRONT', 'BACK', 'SELFIE'] as const;
export type EkycDocumentSide = (typeof EKYC_DOCUMENT_SIDES)[number];

export const REGISTRATION_PROVISIONING_STATUSES = [
  'STARTED',
  'KEYCLOAK_CREATED',
  'FINERACT_CREATED',
  'FINERACT_SAVINGS_CREATED',
  'LOCAL_USER_CREATED',
  'COMPLETED',
  'COMPENSATION_REQUIRED',
  'FAILED',
] as const;
export type RegistrationProvisioningStatus =
  (typeof REGISTRATION_PROVISIONING_STATUSES)[number];
