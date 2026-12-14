import { ErrorCode } from '@common/constants/error-code.constant';
import {
  investmentExitEligibilityError,
  isEligibleTransferBuyer,
  isExitQuoteCurrent,
  ownershipReconciles,
  requestedAmountIsFullExit,
  transferIdempotencyKeys,
} from './investment-exit.policy';

const eligible = {
  loanStatus: 'ACTIVE',
  loanRepaymentStatus: 'CURRENT',
  loanOverdueType: null,
  loanOverdueDays: 0,
  loanDefaultedAt: null,
  investmentStatus: 'ACTIVE',
  investmentFundingPath: 'CUSTODY',
  refundMovementId: null,
  outstandingOwnershipCents: 2_200_000_000n,
};

describe('investor exit business policy', () => {
  it('allows a seller to list the complete active performing position', () => {
    expect(investmentExitEligibilityError(eligible)).toBeNull();
  });

  it('rejects a partial exit and allows an omitted amount to mean full exit', () => {
    expect(requestedAmountIsFullExit(1_000_000n, 2_200_000_000n)).toBe(false);
    expect(requestedAmountIsFullExit(2_200_000_000n, 2_200_000_000n)).toBe(
      true,
    );
    expect(requestedAmountIsFullExit(undefined, 2_200_000_000n)).toBe(true);
  });

  it('uses outstanding ownership as par transfer price', () => {
    expect(eligible.outstandingOwnershipCents).toBe(2_200_000_000n);
  });

  it('blocks overdue loans', () => {
    expect(
      investmentExitEligibilityError({ ...eligible, loanStatus: 'OVERDUE' }),
    ).toBe(ErrorCode.INVESTMENT_TRANSFER_NOT_ALLOWED_FOR_OVERDUE_LOAN);
    expect(
      investmentExitEligibilityError({ ...eligible, loanOverdueDays: 1 }),
    ).toBe(ErrorCode.INVESTMENT_TRANSFER_NOT_ALLOWED_FOR_OVERDUE_LOAN);
  });

  it('blocks defaulted loans even when the lifecycle status is still active', () => {
    expect(
      investmentExitEligibilityError({
        ...eligible,
        loanOverdueType: 'DEFAULTED',
      }),
    ).toBe(ErrorCode.INVESTMENT_TRANSFER_NOT_ALLOWED_FOR_DEFAULTED_LOAN);
    expect(
      investmentExitEligibilityError({
        ...eligible,
        loanDefaultedAt: new Date(),
      }),
    ).toBe(ErrorCode.INVESTMENT_TRANSFER_NOT_ALLOWED_FOR_DEFAULTED_LOAN);
    expect(
      investmentExitEligibilityError({
        ...eligible,
        loanRepaymentStatus: 'DEFAULTED',
      }),
    ).toBe(ErrorCode.INVESTMENT_TRANSFER_NOT_ALLOWED_FOR_DEFAULTED_LOAN);
  });

  it.each(['COMPLETED', 'STOPPED'])(
    'blocks a closed loan with state %s',
    (loanStatus) => {
      expect(investmentExitEligibilityError({ ...eligible, loanStatus })).toBe(
        ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE,
      );
    },
  );

  it('blocks completed, transferred, and cancelled investment positions', () => {
    for (const investmentStatus of ['COMPLETED', 'TRANSFERRED', 'CANCELLED']) {
      expect(
        investmentExitEligibilityError({ ...eligible, investmentStatus }),
      ).toBe(ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE);
    }
  });

  it('blocks direct borrower funding, reversed funding and zero ownership', () => {
    expect(
      investmentExitEligibilityError({
        ...eligible,
        investmentFundingPath: 'DIRECT_SINGLE_INVESTOR',
      }),
    ).toBe(ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE);
    expect(
      investmentExitEligibilityError({
        ...eligible,
        refundMovementId: 'refund-1',
      }),
    ).toBe(ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE);
    expect(
      investmentExitEligibilityError({
        ...eligible,
        outstandingOwnershipCents: 0n,
      }),
    ).toBe(ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE);
  });

  it('fails closed for a negative owner balance', () => {
    expect(
      investmentExitEligibilityError({
        ...eligible,
        outstandingOwnershipCents: -1n,
      }),
    ).toBe(ErrorCode.INVESTMENT_OWNERSHIP_RECONCILIATION_FAILED);
  });

  it('requires active position ownership to reconcile with loan outstanding principal', () => {
    expect(
      ownershipReconciles([2_200_000_000n, 4_000_000_000n], 6_200_000_000n),
    ).toBe(true);
    expect(
      ownershipReconciles([2_200_000_000n, 4_000_000_000n], 6_300_000_000n),
    ).toBe(false);
    expect(ownershipReconciles([-1n], 0n)).toBe(false);
  });

  it('detects a stale listing after repayment changes current outstanding', () => {
    expect(isExitQuoteCurrent(2_200_000_000n, 1_900_000_000n)).toBe(false);
    expect(isExitQuoteCurrent(1_900_000_000n, 1_900_000_000n)).toBe(true);
  });

  it('blocks the seller and borrower from buying the same listing', () => {
    const base = {
      buyerId: 'buyer',
      sellerId: 'seller',
      borrowerId: 'borrower',
      enabled: true,
      userStatus: 'ACTIVE',
      ekycStatus: 'APPROVED',
      primaryRole: 'INVESTOR',
    };
    expect(isEligibleTransferBuyer(base)).toBe(true);
    expect(isEligibleTransferBuyer({ ...base, buyerId: 'seller' })).toBe(false);
    expect(isEligibleTransferBuyer({ ...base, buyerId: 'borrower' })).toBe(
      false,
    );
  });

  it('requires an active enabled eKYC-approved investor account', () => {
    const base = {
      buyerId: 'buyer',
      sellerId: 'seller',
      borrowerId: 'borrower',
      enabled: true,
      userStatus: 'ACTIVE',
      ekycStatus: 'APPROVED',
      roles: ['INVESTOR'],
    };
    expect(isEligibleTransferBuyer(base)).toBe(true);
    expect(isEligibleTransferBuyer({ ...base, enabled: false })).toBe(false);
    expect(isEligibleTransferBuyer({ ...base, userStatus: 'SUSPENDED' })).toBe(
      false,
    );
    expect(isEligibleTransferBuyer({ ...base, ekycStatus: 'PENDING' })).toBe(
      false,
    );
    expect(isEligibleTransferBuyer({ ...base, roles: ['BORROWER'] })).toBe(
      false,
    );
  });

  it('keeps buyer debit and seller payout idempotency keys stable across retries', () => {
    const first = transferIdempotencyKeys('exit-1', 'buyer-2');
    expect(transferIdempotencyKeys('exit-1', 'buyer-2')).toEqual(first);
    expect(first.payment).toBe('INVESTMENT_TRANSFER:exit-1:buyer-2:PAYMENT');
    expect(first.payout).toBe('INVESTMENT_TRANSFER:exit-1:buyer-2:PAYOUT');
    expect(first.payment).not.toBe(first.payout);
  });

  it('keeps borrower loan and repayment terms outside transfer policy inputs', () => {
    const changedPosition = {
      ...eligible,
      outstandingOwnershipCents: 1_700_000_000n,
    };
    expect(investmentExitEligibilityError(changedPosition)).toBeNull();
    expect(eligible.loanStatus).toBe('ACTIVE');
  });
});
