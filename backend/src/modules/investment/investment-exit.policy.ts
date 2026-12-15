import { ErrorCode } from '@common/constants/error-code.constant';
import type { ErrorCode as AppErrorCode } from '@common/constants/error-code.constant';

export type ExitEligibilitySnapshot = {
  loanStatus: string;
  loanRepaymentStatus?: string | null;
  loanOverdueType?: string | null;
  loanOverdueDays?: number | null;
  loanDefaultedAt?: Date | string | null;
  investmentStatus: string;
  investmentFundingPath?: string | null;
  refundMovementId?: string | null;
  outstandingOwnershipCents: bigint;
};

export function investmentExitEligibilityError(
  snapshot: ExitEligibilitySnapshot,
): AppErrorCode | null {
  if (
    snapshot.loanDefaultedAt ||
    snapshot.loanOverdueType === 'DEFAULTED' ||
    snapshot.loanRepaymentStatus === 'DEFAULTED'
  ) {
    return ErrorCode.INVESTMENT_TRANSFER_NOT_ALLOWED_FOR_DEFAULTED_LOAN;
  }
  if (
    snapshot.loanStatus === 'OVERDUE' ||
    snapshot.loanOverdueType ||
    (snapshot.loanOverdueDays ?? 0) > 0 ||
    snapshot.loanRepaymentStatus === 'OVERDUE'
  ) {
    return ErrorCode.INVESTMENT_TRANSFER_NOT_ALLOWED_FOR_OVERDUE_LOAN;
  }
  if (
    snapshot.loanStatus !== 'ACTIVE' ||
    !['CONFIRMED', 'ACTIVE'].includes(snapshot.investmentStatus) ||
    snapshot.investmentFundingPath !== 'CUSTODY' ||
    Boolean(snapshot.refundMovementId)
  ) {
    return ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE;
  }
  if (snapshot.outstandingOwnershipCents < 0n)
    return ErrorCode.INVESTMENT_OWNERSHIP_RECONCILIATION_FAILED;
  if (snapshot.outstandingOwnershipCents === 0n)
    return ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE;
  return null;
}

export function requestedAmountIsFullExit(
  requestedCents: bigint | null | undefined,
  outstandingCents: bigint,
): boolean {
  return (
    requestedCents === undefined ||
    requestedCents === null ||
    requestedCents === outstandingCents
  );
}

export function ownershipReconciles(
  activePositionOwnershipCents: bigint[],
  loanOutstandingCents: bigint,
): boolean {
  return (
    loanOutstandingCents >= 0n &&
    activePositionOwnershipCents.every((amount) => amount >= 0n) &&
    activePositionOwnershipCents.reduce((sum, amount) => sum + amount, 0n) ===
      loanOutstandingCents
  );
}

export function isExitQuoteCurrent(
  quotedCents: bigint,
  currentCents: bigint,
): boolean {
  return quotedCents === currentCents;
}

export function isEligibleTransferBuyer(input: {
  buyerId: string;
  sellerId: string;
  borrowerId: string;
  enabled: boolean;
  userStatus: string;
  ekycStatus: string;
  primaryRole?: string | null;
  roles?: string[] | null;
}): boolean {
  return (
    input.enabled &&
    input.userStatus === 'ACTIVE' &&
    input.ekycStatus === 'APPROVED' &&
    (input.primaryRole === 'INVESTOR' ||
      Boolean(input.roles?.includes('INVESTOR'))) &&
    input.buyerId !== input.sellerId &&
    input.buyerId !== input.borrowerId
  );
}

export function transferIdempotencyKeys(
  exitRequestId: string,
  buyerId: string,
) {
  const prefix = `INVESTMENT_TRANSFER:${exitRequestId}:${buyerId}`;
  return {
    operation: prefix,
    payment: `${prefix}:PAYMENT`,
    payout: `${prefix}:PAYOUT`,
  } as const;
}
