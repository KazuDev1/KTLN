import { EkycStatus } from '@/features/ekyc/types/ekyc.types';
import type { UserRole } from '@/features/auth/types/auth.types';

export type FeaturePermissions = {
  canAccessMarketplace: boolean;
  canBorrow: boolean;
  canCreateWallet: boolean;
  canDeposit: boolean;
  canInvest: boolean;
  canLinkBank: boolean;
  canViewProfile: boolean;
  canWithdraw: boolean;
};

export type NextAction =
  | 'NONE'
  | 'START_EKYC'
  | 'CONTINUE_EKYC'
  | 'RETRY_EKYC'
  | 'REVERIFY';

export function getNextAction(status: EkycStatus): NextAction {
  if (status === 'approved') return 'NONE';
  if (status === 'not_started') return 'START_EKYC';
  if (status === 'in_progress' || status === 'pending_review') return 'CONTINUE_EKYC';
  if (status === 'rejected') return 'RETRY_EKYC';
  if (status === 'expired') return 'REVERIFY';
  return 'START_EKYC';
}

export function getFeaturePermissions(
  status: EkycStatus,
  role?: UserRole,
): FeaturePermissions {
  const isApproved = status === 'approved';
  const isBorrower = !role || role === 'borrower';
  const isInvestor = !role || role === 'investor';

  return {
    canAccessMarketplace: isInvestor,
    canBorrow: isApproved && isBorrower,
    canCreateWallet: isApproved,
    canDeposit: isApproved,
    canInvest: isApproved && isInvestor,
    canLinkBank: isApproved && isInvestor,
    canViewProfile: true,
    canWithdraw: isApproved,
  };
}
