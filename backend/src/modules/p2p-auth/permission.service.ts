import { Injectable } from '@nestjs/common';
import {
  EkycStatus,
  P2pRoleCode,
} from '@infra/database/schemas/database.enums';

export type P2pNextAction =
  | 'NONE'
  | 'START_EKYC'
  | 'CONTINUE_EKYC'
  | 'WAIT_FOR_REVIEW'
  | 'RETRY_EKYC'
  | 'REVERIFY';

export type P2pFeaturePermissions = {
  canAccessMarketplace: boolean;
  canBorrow: boolean;
  canCreateWallet: boolean;
  canDeposit: boolean;
  canInvest: boolean;
  canLinkBank: boolean;
  canViewProfile: boolean;
  canWithdraw: boolean;
};

export const P2pPermission = {
  BORROWER_LOAN_CREATE: 'BORROWER_LOAN_CREATE',
  BORROWER_PROFILE_READ: 'BORROWER_PROFILE_READ',
  BORROWER_PROFILE_UPDATE: 'BORROWER_PROFILE_UPDATE',
  CONTRACT_READ: 'CONTRACT_READ',
  INVESTMENT_CREATE: 'INVESTMENT_CREATE',
  INVESTOR_PROFILE_READ: 'INVESTOR_PROFILE_READ',
  INVESTOR_PROFILE_UPDATE: 'INVESTOR_PROFILE_UPDATE',
  LOAN_MARKETPLACE_READ: 'LOAN_MARKETPLACE_READ',
  NOTIFICATION_READ: 'NOTIFICATION_READ',
  PAYMENT_CREATE: 'PAYMENT_CREATE',
} as const;

export type P2pPermission = (typeof P2pPermission)[keyof typeof P2pPermission];

@Injectable()
export class PermissionService {
  getNextAction(status: EkycStatus): P2pNextAction {
    switch (status) {
      case 'APPROVED':
        return 'NONE';
      case 'NOT_STARTED':
        return 'START_EKYC';
      case 'IN_PROGRESS':
        return 'CONTINUE_EKYC';
      case 'SUBMITTED':
      case 'UNDER_REVIEW':
      case 'PENDING':
      case 'MANUAL_REVIEW':
        return 'WAIT_FOR_REVIEW';
      case 'REJECTED':
      case 'NEEDS_UPDATE':
        return 'RETRY_EKYC';
      case 'EXPIRED':
        return 'REVERIFY';
    }
  }

  getPermissions(
    status: EkycStatus,
    roles: P2pRoleCode[] = ['BORROWER', 'INVESTOR'],
  ): P2pFeaturePermissions {
    const hasApprovedIdentity = status === 'APPROVED';
    const isBorrower = roles.includes('BORROWER');
    const isInvestor = roles.includes('INVESTOR') || roles.includes('LENDER');

    return {
      canAccessMarketplace: isInvestor,
      canBorrow: hasApprovedIdentity && isBorrower,
      canCreateWallet: hasApprovedIdentity,
      canDeposit: hasApprovedIdentity,
      canInvest: hasApprovedIdentity && isInvestor,
      canLinkBank: hasApprovedIdentity && isInvestor,
      canViewProfile: true,
      canWithdraw: hasApprovedIdentity,
    };
  }

  getGrantedPermissions(
    status: EkycStatus,
    roles: P2pRoleCode[],
  ): P2pPermission[] {
    const permissions: P2pPermission[] = [
      P2pPermission.CONTRACT_READ,
      P2pPermission.NOTIFICATION_READ,
    ];
    if (roles.includes('BORROWER')) {
      permissions.push(
        P2pPermission.BORROWER_PROFILE_READ,
        P2pPermission.BORROWER_PROFILE_UPDATE,
      );
      if (status === 'APPROVED') {
        permissions.push(
          P2pPermission.BORROWER_LOAN_CREATE,
          P2pPermission.PAYMENT_CREATE,
        );
      }
    }
    if (roles.includes('INVESTOR') || roles.includes('LENDER')) {
      permissions.push(
        P2pPermission.INVESTOR_PROFILE_READ,
        P2pPermission.INVESTOR_PROFILE_UPDATE,
        P2pPermission.LOAN_MARKETPLACE_READ,
      );
      if (status === 'APPROVED') {
        permissions.push(
          P2pPermission.INVESTMENT_CREATE,
          P2pPermission.PAYMENT_CREATE,
        );
      }
    }
    return [...new Set(permissions)];
  }
}
