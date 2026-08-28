import { Injectable } from '@nestjs/common';
import {
  CustomerRoleCode,
  EkycStatus,
} from '@infra/database/schemas/database.enums';

export type CustomerNextAction =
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
  getNextAction(status: EkycStatus): CustomerNextAction {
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

  private computeCorePermissions(
    status: EkycStatus,
    roles: CustomerRoleCode[],
  ): {
    hasApprovedIdentity: boolean;
    isBorrower: boolean;
    isInvestor: boolean;
  } {
    return {
      hasApprovedIdentity: status === 'APPROVED',
      isBorrower: roles.includes('BORROWER'),
      isInvestor: roles.includes('INVESTOR'),
    };
  }

  getPermissions(
    status: EkycStatus,
    roles: CustomerRoleCode[] = ['BORROWER', 'INVESTOR'],
  ): P2pFeaturePermissions {
    const { hasApprovedIdentity, isBorrower, isInvestor } =
      this.computeCorePermissions(status, roles);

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
    roles: CustomerRoleCode[],
  ): P2pPermission[] {
    const { hasApprovedIdentity, isBorrower, isInvestor } =
      this.computeCorePermissions(status, roles);

    const permissions: P2pPermission[] = [
      P2pPermission.CONTRACT_READ,
      P2pPermission.NOTIFICATION_READ,
    ];
    if (isBorrower) {
      permissions.push(
        P2pPermission.BORROWER_PROFILE_READ,
        P2pPermission.BORROWER_PROFILE_UPDATE,
      );
      if (hasApprovedIdentity) {
        permissions.push(
          P2pPermission.BORROWER_LOAN_CREATE,
          P2pPermission.PAYMENT_CREATE,
        );
      }
    }
    if (isInvestor) {
      permissions.push(
        P2pPermission.INVESTOR_PROFILE_READ,
        P2pPermission.INVESTOR_PROFILE_UPDATE,
        P2pPermission.LOAN_MARKETPLACE_READ,
      );
      if (hasApprovedIdentity) {
        permissions.push(
          P2pPermission.INVESTMENT_CREATE,
          P2pPermission.PAYMENT_CREATE,
        );
      }
    }
    return [...new Set(permissions)];
  }
}
