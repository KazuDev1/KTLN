import { Permission } from '@common/constants/permission.constant';

export const STAFF_ROLES = ['ADMIN', 'EMPLOYEE'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_STATUSES = ['ACTIVE', 'DISABLED'] as const;
export type StaffStatus = (typeof STAFF_STATUSES)[number];

export function staffPermissions(role: StaffRole): Permission[] {
  if (role === 'ADMIN') {
    return [
      Permission.SUPPORT_MANAGE,
      Permission.SYSTEM_CONFIG_MANAGE,
      Permission.USER_CREATE,
      Permission.USER_MANAGE,
      Permission.USER_READ,
      Permission.EKYC_CITIZEN_ID_READ,
      Permission.EKYC_DECIDE,
      Permission.LOAN_DECIDE,
      Permission.USER_UPDATE,
      Permission.FINANCIAL_DATA_READ,
      Permission.DISBURSEMENT_APPROVE,
      Permission.DISBURSEMENT_RETRY,
      Permission.FINANCIAL_ORCHESTRATION,
      Permission.FUNDING_RETRY,
      Permission.FUNDING_REFUND_RETRY,
      Permission.INVESTMENT_REFUND,
      Permission.INVESTOR_RETURN_RECONCILE,
    ];
  }
  return [
    Permission.SUPPORT_MANAGE,
    Permission.USER_READ,
    Permission.FINANCIAL_DATA_READ,
    Permission.FUNDING_REFUND_RETRY,
  ];
}
