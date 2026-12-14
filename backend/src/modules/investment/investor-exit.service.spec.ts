import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { toDecimal128 } from '@common/utils/decimal.util';
import { InvestorExitService } from './investor-exit.service';

const query = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });

function serviceWith(overrides: Record<string, any> = {}) {
  const investments = overrides.investments ?? {
    updateOne: jest.fn().mockReturnValue(query({ modifiedCount: 1 })),
  };
  const exits = overrides.exits ?? {
    findOne: jest.fn().mockReturnValue(query(null)),
    findOneAndUpdate: jest.fn().mockReturnValue(query(null)),
    updateOne: jest.fn().mockReturnValue(query({ modifiedCount: 1 })),
  };
  const transfers = overrides.transfers ?? {
    findOne: jest.fn().mockReturnValue(query(null)),
  };
  const loans = overrides.loans ?? {
    updateOne: jest.fn().mockReturnValue(query({ modifiedCount: 1 })),
  };
  const users = overrides.users ?? {};
  const payments = overrides.payments ?? {};
  const movements = overrides.movements ?? {};
  const banking = overrides.banking ?? {};
  const fineract = overrides.fineract ?? {};
  const financialMovements = overrides.financialMovements ?? {};
  const subject = new InvestorExitService(
    investments,
    exits,
    transfers,
    loans,
    users,
    payments,
    movements,
    banking,
    fineract,
    financialMovements,
  );
  return { subject, investments, exits, transfers, loans };
}

describe('InvestorExitService request lifecycle', () => {
  function sellerRequestFixture(openExitRequestId: string | null = null) {
    const investment = {
      id: 'investment-1',
      loanId: 'loan-1',
      investorId: 'seller-1',
      borrowerId: 'borrower-1',
      sourceSavingsAccountId: 'seller-savings',
      status: 'ACTIVE',
      fundingPath: 'CUSTODY',
      amount: toDecimal128(40_000_000),
      principalReturned: toDecimal128(18_000_000),
      refundedAmount: toDecimal128(0),
      transferredPrincipal: toDecimal128(0),
      interestReceived: toDecimal128(1_250_000),
      refundMovementId: null,
      openExitRequestId,
    };
    const loan = {
      id: 'loan-1',
      borrowerId: 'borrower-1',
      status: 'ACTIVE',
      repaymentStatus: 'CURRENT',
      overdueType: null,
      overdueDays: 0,
      defaultedAt: null,
      outstandingPrincipal: toDecimal128(22_000_000),
      currency: 'VND',
      referenceCode: 'LN-001',
      updatedAt: new Date(),
    };
    let savedRequest: any = null;
    const investments: any = {
      findOne: jest.fn(() => query(investment)),
      find: jest.fn(() => query([investment])),
      findOneAndUpdate: jest.fn(() => query(investment)),
      updateOne: jest.fn(() => query({ modifiedCount: 1 })),
    };
    const exits: any = function (input: any) {
      Object.assign(this, input);
      this.save = jest.fn(async () => {
        savedRequest = this;
        return this;
      });
    };
    exits.findOne = jest.fn(() => query(null));
    exits.findOneAndUpdate = jest.fn(() => query(null));
    exits.updateOne = jest.fn(() => query({ modifiedCount: 1 }));
    const loans: any = {
      findOne: jest.fn(() => query(loan)),
      findOneAndUpdate: jest.fn(() => query(loan)),
      updateOne: jest.fn(() => query({ modifiedCount: 1 })),
    };
    const payments = { exists: jest.fn(() => query(false)) };
    const { subject } = serviceWith({ investments, exits, loans, payments });
    (subject as any).withLoanLock = async (
      _loan: any,
      _key: string,
      operation: (release: () => void) => Promise<any>,
    ) => operation(() => undefined);
    return {
      subject,
      investment,
      loan,
      investments,
      exits,
      payments,
      get savedRequest() {
        return savedRequest;
      },
    };
  }

  function sellerPayoutRecoveryFixture(sellerPayoutCompleted = false) {
    const request: any = {
      id: 'exit-1',
      loanId: 'loan-1',
      investmentId: 'investment-1',
      sellerInvestorId: 'seller-1',
      buyerInvestorId: null,
      status: 'LISTED',
      currency: 'VND',
      eligiblePrincipal: toDecimal128(22_000_000),
      requestedPrincipal: toDecimal128(22_000_000),
      transferPrice: toDecimal128(22_000_000),
      expiresAt: new Date(Date.now() + 60_000),
      sellerAcceptance: {
        accruedInterestWaiverAccepted: true,
        acceptedAt: new Date(),
        termsVersion: 'INVESTOR_TRANSFER_MVP_V1',
        termsHash: 'seller-hash',
      },
    };
    const sellerPosition: any = {
      id: 'investment-1',
      investorId: 'seller-1',
      borrowerId: 'borrower-1',
      loanId: 'loan-1',
      status: 'ACTIVE',
      fundingPath: 'CUSTODY',
      sourceSavingsAccountId: 'seller-savings',
      amount: toDecimal128(40_000_000),
      principalReturned: toDecimal128(18_000_000),
      refundedAmount: toDecimal128(0),
      transferredPrincipal: toDecimal128(0),
      openExitRequestId: 'exit-1',
    };
    const loan: any = {
      id: 'loan-1',
      borrowerId: 'borrower-1',
      status: 'ACTIVE',
      repaymentStatus: 'CURRENT',
      overdueType: null,
      overdueDays: 0,
      defaultedAt: null,
      outstandingPrincipal: toDecimal128(22_000_000),
      annualInterestRate: toDecimal128(12),
      termMonths: 12,
      referenceCode: 'LN-001',
      repaymentOperationKey: null,
    };
    let transfer: any = null;
    const exits: any = {
      findOne: jest.fn(() => query(request)),
      findOneAndUpdate: jest.fn((_filter: any, update: any) => {
        Object.assign(request, update.$set);
        return query(request);
      }),
      updateOne: jest.fn((_filter: any, update: any) => {
        Object.assign(request, update.$set);
        return query({ modifiedCount: 1 });
      }),
    };
    const investments: any = {
      findOne: jest.fn(() => query(sellerPosition)),
      find: jest.fn((filter: any) =>
        query(filter.investorId ? [] : [sellerPosition]),
      ),
      updateOne: jest.fn(() => query({ modifiedCount: 1 })),
    };
    const transfers: any = function (input: any) {
      Object.assign(this, input, { id: 'transfer-1' });
      this.save = jest.fn(async () => {
        transfer = this;
        return this;
      });
    };
    transfers.findOne = jest.fn(() => ({
      exec: jest.fn().mockImplementation(async () => transfer),
      select: jest.fn(() => ({
        lean: jest.fn(() => query(transfer ? { id: transfer.id } : null)),
      })),
    }));
    transfers.updateOne = jest.fn((_filter: any, update: any) => {
      Object.assign(transfer ?? {}, update.$set);
      return query({ modifiedCount: 1 });
    });
    const loans: any = {
      findOne: jest.fn(() => ({
        ...query(loan),
        select: jest.fn(() => ({ lean: jest.fn(() => query(loan)) })),
      })),
      findOneAndUpdate: jest.fn((_filter: any, update: any) => {
        Object.assign(loan, update.$set);
        return query(loan);
      }),
      updateOne: jest.fn((_filter: any, update: any) => {
        if (update.$unset) {
          delete loan.repaymentOperationKey;
          delete loan.repaymentOperationAt;
        } else Object.assign(loan, update.$set);
        return query({ modifiedCount: 1 });
      }),
    };
    const movements: any = { findOne: jest.fn() };
    const financialMovements: any = {
      createPending: jest.fn(async (input: any) => ({
        id: `movement-${input.type}`,
        ...input,
      })),
      execute: jest
        .fn()
        .mockResolvedValueOnce({ completed: true })
        .mockResolvedValueOnce({ completed: sellerPayoutCompleted }),
    };
    const { subject } = serviceWith({
      investments,
      exits,
      transfers,
      loans,
      users: {},
      payments: { exists: jest.fn(() => query(false)) },
      movements,
      banking: {
        getDefaultBankAccount: jest
          .fn()
          .mockResolvedValue({ id: 'buyer-savings', status: 'ACTIVE' }),
        listAccounts: jest.fn().mockResolvedValue({
          accounts: [{ id: 'seller-savings', status: 'ACTIVE' }],
        }),
      },
      fineract: {
        getSettlementSavingsAccountId: jest
          .fn()
          .mockReturnValue('settlement-savings'),
        getSavingsAccount: jest.fn().mockResolvedValue({
          id: 'buyer-savings',
          active: true,
          availableBalance: 50_000_000,
        }),
      },
      financialMovements,
    });
    (subject as any).assertBuyerEligible = jest
      .fn()
      .mockResolvedValue({ id: 'buyer-savings', status: 'ACTIVE' });
    const applyOwnershipTransfer = jest.fn();
    (subject as any).applyOwnershipTransfer = applyOwnershipTransfer;
    return {
      subject,
      request,
      sellerPosition,
      loan,
      financialMovements,
      applyOwnershipTransfer,
      get transfer() {
        return transfer;
      },
    };
  }

  it('creates a seller listing at the exact remaining ownership and stores accepted quote evidence', async () => {
    const fixture = sellerRequestFixture();
    const acceptance = {
      acceptedAt: new Date(),
      securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP' as const,
      accruedInterestWaiverAccepted: true,
      termsHash: 'seller-terms-hash',
      termsVersion: 'INVESTOR_TRANSFER_MVP_V1' as const,
      verificationReference: 'seller-otp-ref',
    };

    const result = await fixture.subject.createRequest(
      'seller-1',
      'investment-1',
      acceptance,
    );

    expect(result).toMatchObject({
      loanId: 'loan-1',
      investmentId: 'investment-1',
      sellerInvestorId: 'seller-1',
      status: 'LISTED',
      eligiblePrincipal: 22_000_000,
      transferPrice: 22_000_000,
      currency: 'VND',
    });
    expect(fixture.investments.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'investment-1',
        $or: [
          { openExitRequestId: null },
          { openExitRequestId: { $exists: false } },
        ],
      }),
      expect.objectContaining({
        $set: { openExitRequestId: expect.any(String) },
      }),
      { returnDocument: 'after' },
    );
    expect(fixture.savedRequest.sellerAcceptance).toMatchObject({
      eligiblePrincipal: 22_000_000,
      investmentId: 'investment-1',
      sellerInvestorId: 'seller-1',
      transferPrice: 22_000_000,
      verificationReference: 'seller-otp-ref',
    });
    expect(fixture.savedRequest.sellerAcceptance.termsHash).toMatch(
      /^[a-f0-9]{64}$/,
    );
    expect(fixture.savedRequest.sellerAcceptance.termsHash).not.toBe(
      'seller-terms-hash',
    );
  });

  it('rejects a partial seller amount before reserving the position', async () => {
    const fixture = sellerRequestFixture();

    await expect(
      fixture.subject.createRequest(
        'seller-1',
        'investment-1',
        {} as any,
        '10000000',
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.PARTIAL_INVESTMENT_EXIT_NOT_SUPPORTED,
    });
    expect(fixture.investments.findOneAndUpdate).not.toHaveBeenCalled();
    expect(fixture.savedRequest).toBeNull();
  });

  it('rejects a duplicate active exit request for the same position', async () => {
    const fixture = sellerRequestFixture('exit-existing');
    fixture.exits.findOne.mockReturnValue(
      query({ id: 'exit-existing', status: 'LISTED' }),
    );

    await expect(
      fixture.subject.createRequest('seller-1', 'investment-1', {
        accruedInterestWaiverAccepted: true,
      } as any),
    ).rejects.toMatchObject({ code: ErrorCode.ACTIVE_EXIT_REQUEST_EXISTS });
    expect(fixture.investments.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('uses an atomic LISTED-to-MATCHED condition so only one buyer reserves a listing', async () => {
    const stored: any = {
      id: 'exit-1',
      loanId: 'loan-1',
      investmentId: 'investment-1',
      sellerInvestorId: 'seller-1',
      eligiblePrincipal: toDecimal128(22_000_000),
      transferPrice: toDecimal128(22_000_000),
      currency: 'VND',
      expiresAt: new Date(Date.now() + 60_000),
      status: 'LISTED',
      buyerInvestorId: null,
    };
    let reservationAvailable = true;
    const exits: any = {
      findOne: jest.fn(() => query({ ...stored })),
      findOneAndUpdate: jest.fn((filter: any, update: any) => {
        if (!reservationAvailable || stored.status !== filter.status)
          return query(null);
        reservationAvailable = false;
        Object.assign(stored, update.$set);
        return query({ ...stored });
      }),
    };
    const { subject } = serviceWith({ exits });
    (subject as any).assertBuyerEligible = jest
      .fn()
      .mockResolvedValue({ id: 'buyer-savings', status: 'ACTIVE' });
    let loanCalls = 0;
    (subject as any).loan = jest.fn(async () => {
      loanCalls += 1;
      if (loanCalls <= 2)
        return {
          id: 'loan-1',
          annualInterestRate: toDecimal128(12),
          termMonths: 12,
        };
      throw new Error('stop-after-atomic-match');
    });

    const results = await Promise.allSettled([
      subject.accept('buyer-1', 'exit-1', {} as any),
      subject.accept('buyer-2', 'exit-1', {} as any),
    ]);
    expect(
      results.filter(
        (result) =>
          result.status === 'rejected' &&
          String(result.reason).includes('stop-after-atomic-match'),
      ),
    ).toHaveLength(1);
    expect(
      results.filter(
        (result) =>
          result.status === 'rejected' &&
          result.reason?.code === ErrorCode.EXIT_REQUEST_ALREADY_MATCHED,
      ),
    ).toHaveLength(1);
    expect(exits.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'LISTED', id: 'exit-1' }),
      expect.objectContaining({
        $set: expect.objectContaining({ status: 'MATCHED' }),
      }),
      expect.any(Object),
    );
    expect(stored.status).toBe('MATCHED');
    expect(stored.buyerInvestorId).toBe('buyer-1');
    expect(stored.buyerAcceptance.termsHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects a different buyer after the listing has already been matched', async () => {
    const exits = {
      findOne: jest.fn(() =>
        query({
          id: 'exit-1',
          status: 'MATCHED',
          buyerInvestorId: 'buyer-1',
          sellerInvestorId: 'seller-1',
        }),
      ),
    };
    const { subject } = serviceWith({ exits });

    await expect(
      subject.accept('buyer-2', 'exit-1', {} as any),
    ).rejects.toMatchObject({ code: ErrorCode.EXIT_REQUEST_ALREADY_MATCHED });
  });

  it('keeps a buyer-debited transfer recoverable when seller payout is pending and does not switch ownership early', async () => {
    const fixture = sellerPayoutRecoveryFixture();
    const acceptance = {
      acceptedAt: new Date(),
      termsVersion: 'INVESTOR_TRANSFER_MVP_V1' as const,
      termsHash: 'buyer-hash',
      securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP' as const,
      verificationReference: 'buyer-otp-ref',
    };

    await expect(
      fixture.subject.accept('buyer-1', 'exit-1', acceptance),
    ).rejects.toMatchObject({
      code: ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
    });

    expect(fixture.financialMovements.execute).toHaveBeenNthCalledWith(
      1,
      'INVESTMENT_TRANSFER:exit-1:buyer-1:PAYMENT',
    );
    expect(fixture.financialMovements.execute).toHaveBeenNthCalledWith(
      2,
      'INVESTMENT_TRANSFER:exit-1:buyer-1:PAYOUT',
    );
    expect(fixture.applyOwnershipTransfer).not.toHaveBeenCalled();
    expect(fixture.request.status).toBe('TRANSFER_PENDING');
    expect(fixture.transfer.status).toBe('TRANSFER_PENDING');
    expect(fixture.loan.repaymentOperationKey).toBe(
      'INVESTMENT_TRANSFER:exit-1:buyer-1',
    );
    expect(fixture.sellerPosition.status).toBe('ACTIVE');
    expect(fixture.sellerPosition.investorId).toBe('seller-1');
  });

  it('retains a completed buyer debit and seller payout for ownership-write reconciliation', async () => {
    const fixture = sellerPayoutRecoveryFixture(true);
    fixture.applyOwnershipTransfer.mockRejectedValue(
      new Error('local ownership write failed'),
    );
    const acceptance = {
      acceptedAt: new Date(),
      termsVersion: 'INVESTOR_TRANSFER_MVP_V1' as const,
      termsHash: 'buyer-hash',
      securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP' as const,
      verificationReference: 'buyer-otp-ref',
    };

    await expect(
      fixture.subject.accept('buyer-1', 'exit-1', acceptance),
    ).rejects.toThrow('local ownership write failed');

    expect(fixture.financialMovements.execute).toHaveBeenNthCalledWith(
      1,
      'INVESTMENT_TRANSFER:exit-1:buyer-1:PAYMENT',
    );
    expect(fixture.financialMovements.execute).toHaveBeenNthCalledWith(
      2,
      'INVESTMENT_TRANSFER:exit-1:buyer-1:PAYOUT',
    );
    expect(fixture.request.status).toBe('TRANSFER_PENDING');
    expect(fixture.transfer.status).toBe('TRANSFER_PENDING');
    expect(fixture.loan.repaymentOperationKey).toBe(
      'INVESTMENT_TRANSFER:exit-1:buyer-1',
    );
    expect(fixture.sellerPosition.status).toBe('ACTIVE');
    expect(fixture.sellerPosition.investorId).toBe('seller-1');
  });

  it('cancels a listed seller request and releases its position guard', async () => {
    const request = {
      id: 'exit-1',
      investmentId: 'investment-1',
      sellerInvestorId: 'seller-1',
      status: 'LISTED',
      loanId: 'loan-1',
      requestedPrincipal: toDecimal128(2_200_000),
      eligiblePrincipal: toDecimal128(2_200_000),
      transferPrice: toDecimal128(2_200_000),
      currency: 'VND',
    };
    const cancelled = {
      ...request,
      status: 'CANCELLED',
      cancelledAt: new Date(),
    };
    const exits = {
      findOne: jest.fn().mockReturnValue(query(request)),
      findOneAndUpdate: jest.fn().mockReturnValue(query(cancelled)),
    };
    const investments = {
      updateOne: jest.fn().mockReturnValue(query({ modifiedCount: 1 })),
    };
    const { subject } = serviceWith({ exits, investments });

    await expect(
      subject.cancelRequest('seller-1', 'exit-1'),
    ).resolves.toMatchObject({ status: 'CANCELLED' });
    expect(exits.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ status: { $in: ['REQUESTED', 'LISTED'] } }),
      expect.objectContaining({
        $set: expect.objectContaining({ status: 'CANCELLED' }),
      }),
      expect.any(Object),
    );
    expect(investments.updateOne).toHaveBeenCalledWith(
      {
        id: 'investment-1',
        investorId: 'seller-1',
        openExitRequestId: 'exit-1',
      },
      { $set: { openExitRequestId: null } },
    );
  });

  it('makes seller cancellation idempotent and retries guard cleanup', async () => {
    const request = {
      id: 'exit-1',
      investmentId: 'investment-1',
      sellerInvestorId: 'seller-1',
      status: 'CANCELLED',
      loanId: 'loan-1',
      requestedPrincipal: toDecimal128(2_200_000),
      eligiblePrincipal: toDecimal128(2_200_000),
      transferPrice: toDecimal128(2_200_000),
      currency: 'VND',
    };
    const exits = { findOne: jest.fn().mockReturnValue(query(request)) };
    const investments = {
      updateOne: jest.fn().mockReturnValue(query({ modifiedCount: 1 })),
    };
    const { subject } = serviceWith({ exits, investments });

    await expect(
      subject.cancelRequest('seller-1', 'exit-1'),
    ).resolves.toMatchObject({ status: 'CANCELLED' });
    expect(investments.updateOne).toHaveBeenCalledTimes(1);
  });

  it('rejects seller cancellation once a buyer has matched', async () => {
    const exits = {
      findOne: jest.fn().mockReturnValue(
        query({
          id: 'exit-1',
          investmentId: 'investment-1',
          sellerInvestorId: 'seller-1',
          status: 'PAYMENT_PENDING',
        }),
      ),
    };
    const investments = { updateOne: jest.fn() };
    const { subject } = serviceWith({ exits, investments });

    await expect(
      subject.cancelRequest('seller-1', 'exit-1'),
    ).rejects.toMatchObject({ code: ErrorCode.EXIT_REQUEST_NOT_CANCELLABLE });
    expect(investments.updateOne).not.toHaveBeenCalled();
  });

  it('releases a buyer reservation when an insufficient-balance failure happened before payment', async () => {
    const matched = {
      id: 'exit-1',
      investmentId: 'investment-1',
      sellerInvestorId: 'seller-1',
      buyerInvestorId: 'buyer-1',
      status: 'MATCHED',
      paymentStartedAt: null,
    };
    const exits = {
      findOne: jest.fn().mockReturnValue(query(matched)),
      updateOne: jest.fn().mockReturnValue(query({ modifiedCount: 1 })),
    };
    const loans = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn(() => ({
          lean: jest.fn(() =>
            query({
              id: 'loan-1',
              status: 'ACTIVE',
              repaymentOperationKey: null,
            }),
          ),
        })),
      }),
    };
    const transfers = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn(() => ({ lean: jest.fn(() => query(null)) })),
      }),
    };
    const { subject } = serviceWith({ exits, loans, transfers });

    await (subject as any).releaseUnpaidReservation(
      'loan-1',
      'INVESTMENT_TRANSFER:exit-1:buyer-1',
      'exit-1',
      'buyer-1',
    );

    expect(exits.updateOne).toHaveBeenCalledWith(
      {
        id: 'exit-1',
        buyerInvestorId: 'buyer-1',
        status: 'MATCHED',
        paymentStartedAt: null,
      },
      {
        $set: {
          buyerAcceptance: null,
          buyerInvestorId: null,
          matchedAt: null,
          status: 'LISTED',
        },
      },
    );
  });

  it('fails and releases a matched request when borrower payoff closed the loan before transfer lock', async () => {
    const matched = {
      id: 'exit-1',
      investmentId: 'investment-1',
      sellerInvestorId: 'seller-1',
      buyerInvestorId: 'buyer-1',
      status: 'MATCHED',
      paymentStartedAt: null,
    };
    const exits = {
      findOne: jest.fn().mockReturnValue(query(matched)),
      updateOne: jest.fn().mockReturnValue(query({ modifiedCount: 1 })),
    };
    const loans = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn(() => ({
          lean: jest.fn(() =>
            query({
              id: 'loan-1',
              status: 'REPAID',
              repaymentOperationKey: null,
            }),
          ),
        })),
      }),
    };
    const transfers = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn(() => ({ lean: jest.fn(() => query(null)) })),
      }),
    };
    const investments = {
      updateOne: jest.fn().mockReturnValue(query({ modifiedCount: 1 })),
    };
    const { subject } = serviceWith({ exits, loans, transfers, investments });

    await (subject as any).releaseUnpaidReservation(
      'loan-1',
      'INVESTMENT_TRANSFER:exit-1:buyer-1',
      'exit-1',
      'buyer-1',
    );

    expect(exits.updateOne).toHaveBeenCalledWith(
      {
        id: 'exit-1',
        buyerInvestorId: 'buyer-1',
        status: 'MATCHED',
        paymentStartedAt: null,
      },
      {
        $set: expect.objectContaining({
          failureCode: ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE,
          status: 'FAILED',
        }),
      },
    );
    expect(investments.updateOne).toHaveBeenCalledWith(
      {
        id: 'investment-1',
        investorId: 'seller-1',
        openExitRequestId: 'exit-1',
      },
      { $set: { openExitRequestId: null } },
    );
  });

  it('returns a completed transfer on retry without starting another debit', async () => {
    const transfer = {
      id: 'transfer-1',
      exitRequestId: 'exit-1',
      fromInvestorId: 'seller-1',
      toInvestorId: 'buyer-1',
      principalTransferred: toDecimal128(2_200_000),
      transferPrice: toDecimal128(2_200_000),
      sellerOutstandingBefore: toDecimal128(2_200_000),
      sellerOutstandingAfter: toDecimal128(0),
      buyerOutstandingBefore: toDecimal128(0),
      buyerOutstandingAfter: toDecimal128(2_200_000),
      effectiveAt: new Date(),
      currency: 'VND',
      status: 'COMPLETED',
      completedAt: new Date(),
      paymentMovementId: 'payment-movement-1',
      payoutMovementId: 'payout-movement-1',
      providerReference: 'p1|p2',
      buyerInvestmentId: 'buyer-position-1',
    };
    const exits = {
      findOne: jest.fn().mockReturnValue(
        query({
          id: 'exit-1',
          loanId: 'loan-1',
          buyerInvestorId: 'buyer-1',
          status: 'COMPLETED',
        }),
      ),
    };
    const transfers = { findOne: jest.fn().mockReturnValue(query(transfer)) };
    const loans = {
      updateOne: jest.fn().mockReturnValue(query({ modifiedCount: 1 })),
    };
    const financialMovements = { createPending: jest.fn(), execute: jest.fn() };
    const { subject } = serviceWith({
      exits,
      transfers,
      loans,
      financialMovements,
    });

    await expect(
      subject.accept('buyer-1', 'exit-1', {} as any),
    ).resolves.toMatchObject({ id: 'transfer-1' });
    expect(loans.updateOne).toHaveBeenCalledWith(
      {
        id: 'loan-1',
        repaymentOperationKey: 'INVESTMENT_TRANSFER:exit-1:buyer-1',
      },
      { $unset: { repaymentOperationKey: 1, repaymentOperationAt: 1 } },
    );
    expect(financialMovements.createPending).not.toHaveBeenCalled();
    expect(financialMovements.execute).not.toHaveBeenCalled();
  });

  it('does not expose borrower identity or contact data in marketplace listings', async () => {
    const now = new Date();
    const exits = {
      find: jest.fn((filter: any) => {
        if (filter.expiresAt?.$lte) {
          return {
            select: jest.fn(() => ({
              limit: jest.fn(() => ({ lean: jest.fn(() => query([])) })),
            })),
          };
        }
        return {
          sort: jest.fn().mockReturnValue({
            limit: jest.fn().mockReturnValue({
              lean: jest.fn().mockReturnValue(
                query([
                  {
                    id: 'exit-1',
                    loanId: 'loan-1',
                    eligiblePrincipal: toDecimal128(2_200_000),
                    transferPrice: toDecimal128(2_200_000),
                    currency: 'VND',
                    listedAt: now,
                    expiresAt: new Date(now.getTime() + 60_000),
                    sellerInvestorId: 'seller-1',
                  },
                ]),
              ),
            }),
          }),
        };
      }),
    };
    const loans = {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue(
            query([
              {
                id: 'loan-1',
                referenceCode: 'LN-1',
                status: 'ACTIVE',
                overdueType: null,
                repaymentStatus: 'CURRENT',
                overdueDays: 0,
                annualInterestRate: toDecimal128(12),
                termMonths: 12,
                actualDisbursementDate: now,
                currency: 'VND',
                borrowerId: 'private-borrower',
                borrowerName: 'Private Name',
                borrowerEmail: 'private@example.test',
              },
            ]),
          ),
        }),
      }),
    };
    const { subject } = serviceWith({ exits, loans });

    const listings = await subject.listings('buyer-1');
    expect(listings).toHaveLength(1);
    expect(JSON.stringify(listings)).not.toContain('private-borrower');
    expect(JSON.stringify(listings)).not.toContain('private@example.test');
    expect(listings[0]).toMatchObject({
      transferPrice: 2_200_000,
      loan: { status: 'ACTIVE', performanceStatus: 'PERFORMING' },
    });
  });

  it('fails closed when local ownership and loan outstanding do not reconcile', async () => {
    const investment = {
      amount: toDecimal128(5_000_000),
      principalReturned: toDecimal128(0),
      refundedAmount: toDecimal128(0),
      transferredPrincipal: toDecimal128(0),
    };
    const investments = {
      find: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue([investment]) }),
    };
    const { subject } = serviceWith({ investments });

    await expect(
      (subject as any).assertOwnershipReconciles({
        id: 'loan-1',
        outstandingPrincipal: toDecimal128(4_000_000),
      }),
    ).rejects.toBeInstanceOf(AppException);
    await expect(
      (subject as any).assertOwnershipReconciles({
        id: 'loan-1',
        outstandingPrincipal: toDecimal128(4_000_000),
      }),
    ).rejects.toMatchObject({
      code: ErrorCode.INVESTMENT_OWNERSHIP_RECONCILIATION_FAILED,
    });
  });

  it('closes the original position and creates the buyer position once', async () => {
    const seller: any = {
      id: 'investment-1',
      investorId: 'seller-1',
      borrowerId: 'borrower-1',
      loanId: 'loan-1',
      status: 'ACTIVE',
      amount: toDecimal128(40_000_000),
      principalReturned: toDecimal128(18_000_000),
      refundedAmount: toDecimal128(0),
      transferredPrincipal: toDecimal128(0),
      openExitRequestId: 'exit-1',
      loanOfferHash: 'hash',
      loanOfferId: 'offer',
      loanOfferVersion: 1,
    };
    let buyer: any = null;
    const investmentModel: any = function (input: any) {
      Object.assign(this, input, { id: 'buyer-position-1' });
      this.save = jest.fn(async () => {
        buyer = this;
        return this;
      });
    };
    investmentModel.findOne = jest.fn((filter: any) =>
      query(filter.transferOriginId ? buyer : seller),
    );
    investmentModel.updateOne = jest.fn((_filter: any, update: any) => {
      seller.transferredPrincipal = toDecimal128(
        Number(seller.transferredPrincipal.toString()) +
          Number(update.$inc.transferredPrincipal.toString()),
      );
      seller.status = update.$set.status;
      seller.openExitRequestId = null;
      return query({ modifiedCount: 1 });
    });
    const { subject } = serviceWith({ investments: investmentModel });
    const request = {
      id: 'exit-1',
      loanId: 'loan-1',
      investmentId: 'investment-1',
      sellerInvestorId: 'seller-1',
    };
    const transfer = {
      effectiveAt: new Date(),
      principalTransferred: toDecimal128(22_000_000),
    };

    const result = await (subject as any).applyOwnershipTransfer(
      request,
      transfer,
      seller,
      'buyer-1',
      'buyer-savings',
    );
    expect(result).toMatchObject({
      id: 'buyer-position-1',
      investorId: 'buyer-1',
      amount: toDecimal128(22_000_000),
      status: 'ACTIVE',
    });
    expect(investmentModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'investment-1',
        openExitRequestId: 'exit-1',
      }),
      expect.objectContaining({
        $inc: { transferredPrincipal: toDecimal128(22_000_000) },
        $set: expect.objectContaining({
          openExitRequestId: null,
          status: 'TRANSFERRED',
        }),
      }),
    );
    expect(buyer).toMatchObject({
      transferOriginId: 'exit-1',
      transferFromInvestmentId: 'investment-1',
      autoInvestConfigId: null,
      origin: 'MANUAL',
    });

    const repeated = await (subject as any).applyOwnershipTransfer(
      request,
      transfer,
      seller,
      'buyer-1',
      'buyer-savings',
    );
    expect(repeated).toBe(buyer);
    expect(investmentModel.updateOne).toHaveBeenCalledTimes(1);
  });
});
