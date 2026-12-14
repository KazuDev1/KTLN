import { setup } from './financial-test.fixture';
import { toDecimal128 } from '@common/utils/decimal.util';
describe('early settlement financial integration with persistence/provider adapters', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-02T00:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());
  it('collects 105032877 once, forecloses provider for 100032877 and pays three investors', async () => {
    const state = await setup();
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    expect(quote).toMatchObject({
      dueUnpaidInterest: 0,
      accruedNotDueInterest: 32_877,
      totalInterest: 32_877,
      earlySettlementFee: 5_000_000,
      totalPayoffAmount: 105_032_877,
    });
    const result = await state.confirm(quote);
    expect(result.allocationStatus).toBe('COMPLETED');
    expect(state.balances.borrower).toBe(94_967_123);
    // 32877 × 50% = 16438.5; A has the largest remainder and receives the residual VND.
    expect(state.balances.A).toBe(52_516_439);
    expect(state.balances.B).toBe(31_509_863);
    expect(state.balances.C).toBe(21_006_575);
    expect(state.balances.custody).toBe(0);
    expect(state.loan.status).toBe('COMPLETED');
    expect(Number(state.loan.outstandingPrincipal)).toBe(0);
    expect(state.providerTransactions).toEqual([
      expect.objectContaining({
        amount: 100_032_877,
        principalPortion: 100_000_000,
        interestPortion: 32_877,
      }),
    ]);
    expect(state.balances.A + state.balances.B + state.balances.C).toBe(
      quote.totalPayoffAmount,
    );
    expect(
      state.payments.rows.filter((p: any) => p.type === 'REPAYMENT'),
    ).toHaveLength(1);
    expect(state.fineract.forecloseLoan).toHaveBeenCalledTimes(1);
  });
  it('historical provider interest 145817 splits into 120000 + 25817 without double counting', async () => {
    const state = await setup({
      principal: 10_000_000,
      dueInterest: 120_000,
      interest: 145_817,
      penalty: 1_362,
      legacy: true,
    });
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    expect(quote).toMatchObject({
      dueUnpaidInterest: 120_000,
      accruedNotDueInterest: 25_817,
      totalInterest: 145_817,
      lateFees: 1_362,
      earlySettlementFee: 0,
      totalPayoffAmount: 10_147_179,
      policySource: 'LEGACY_NO_SNAPSHOT',
    });
    expect(quote.dueUnpaidInterest + quote.accruedNotDueInterest).toBe(
      quote.totalInterest,
    );
    await state.confirm(quote);
    expect(state.balances.borrower).toBe(189_852_821);
  });
  it('includes only installments due by the 10 October payoff cutoff', async () => {
    jest.setSystemTime(new Date('2026-10-10T00:00:00Z'));
    const state = await setup({
      dueInterest: 1_000_000,
      interest: 1_300_000,
      firstDueDate: [2026, 10, 1],
      secondDueDate: [2026, 11, 1],
    });
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    expect(quote).toMatchObject({
      dueUnpaidInterest: 1_000_000,
      accruedNotDueInterest: 300_000,
      totalInterest: 1_300_000,
      earlySettlementFee: 1_000_000,
      totalPayoffAmount: 102_300_000,
    });
    expect(quote.dueUnpaidInterest + quote.accruedNotDueInterest).toBe(
      quote.totalInterest,
    );
  });
  it('rejects schedule interest due above the provider foreclosure interest', async () => {
    const state = await setup({ dueInterest: 1_300_000, interest: 1_200_000 });
    await expect(
      state.service.getPayoffQuote('borrower', 'loan-1'),
    ).rejects.toMatchObject({ code: 'REPAYMENT_SCHEDULE_UNAVAILABLE' });
  });
  it('keeps overdue penalty separate from investor compensation', async () => {
    const state = await setup({
      dueInterest: 500_000,
      interest: 600_000,
      penalty: 50_000,
    });
    state.loan.status = 'OVERDUE';
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    await state.confirm(quote);
    expect(quote).toMatchObject({
      dueUnpaidInterest: 500_000,
      accruedNotDueInterest: 100_000,
      lateFees: 50_000,
      earlySettlementFee: 5_000_000,
    });
    expect(state.balances.custody).toBe(50_000); // existing penalty beneficiary remains unchanged
  });
  it('rejects DEFAULTED before requesting provider foreclosure', async () => {
    const state = await setup();
    state.loan.repaymentStatus = 'DEFAULTED';
    await expect(
      state.service.getPayoffQuote('borrower', 'loan-1'),
    ).rejects.toMatchObject({
      code: 'EARLY_SETTLEMENT_NOT_ALLOWED_FOR_DEFAULTED_LOAN',
    });
    expect(state.fineract.getLoanForeclosureTemplate).not.toHaveBeenCalled();
  });
  it('rejects an expired quote without debiting', async () => {
    const state = await setup();
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    jest.advanceTimersByTime(120001);
    await expect(state.confirm(quote)).rejects.toMatchObject({
      code: 'PAYOFF_QUOTE_STALE',
    });
    expect(state.fineract.transferSavingsFunds).not.toHaveBeenCalled();
  });
  it('rejects stale outstanding before debiting', async () => {
    const state = await setup();
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    state.fineract.getLoanForeclosureTemplate.mockResolvedValue({
      amount: 90_032_877,
      principalPortion: 90_000_000,
      interestPortion: 32_877,
      penaltyChargesPortion: 0,
      feeChargesPortion: 0,
    });
    await expect(state.confirm(quote)).rejects.toMatchObject({
      code: 'PAYOFF_QUOTE_STALE',
    });
    expect(state.fineract.transferSavingsFunds).not.toHaveBeenCalled();
  });
  it('recalculates the fee on a fresh quote after outstanding principal changes', async () => {
    const state = await setup();
    const original = await state.service.getPayoffQuote('borrower', 'loan-1');
    state.fineract.getLoanForeclosureTemplate.mockResolvedValue({
      amount: 90_032_877,
      principalPortion: 90_000_000,
      interestPortion: 32_877,
      penaltyChargesPortion: 0,
      feeChargesPortion: 0,
    });
    await expect(state.confirm(original)).rejects.toMatchObject({
      code: 'PAYOFF_QUOTE_STALE',
    });
    const refreshed = await state.service.getPayoffQuote('borrower', 'loan-1');
    expect(refreshed).toMatchObject({
      outstandingPrincipal: 90_000_000,
      earlySettlementFee: 4_500_000,
      totalPayoffAmount: 94_532_877,
    });
    expect(state.fineract.transferSavingsFunds).not.toHaveBeenCalled();
  });
  it('rejects insufficient balance and never closes provider', async () => {
    const state = await setup();
    state.balances.borrower = 100_000_000;
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    await expect(state.confirm(quote)).rejects.toMatchObject({
      code: 'INSUFFICIENT_BALANCE',
    });
    expect(state.fineract.forecloseLoan).not.toHaveBeenCalled();
    expect(state.fineract.transferSavingsFunds).not.toHaveBeenCalled();
  });
  it('network retry after expiry with a different client key returns prior settlement', async () => {
    const state = await setup();
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    const first = await state.confirm(quote);
    jest.advanceTimersByTime(300000);
    const retry = await state.confirm(quote, 'different-network-key-002');
    expect(retry.paymentId).toBe(first.paymentId);
    expect(state.fineract.forecloseLoan).toHaveBeenCalledTimes(1);
    expect(
      state.providerTransfers.filter(
        (tx) => tx.fromSavingsAccountId === 'borrower',
      ),
    ).toHaveLength(1);
  });
  it('simultaneous double confirmation cannot debit twice', async () => {
    const state = await setup();
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    const results = await Promise.allSettled([
      state.confirm(quote),
      state.confirm(quote, 'other-double-click-003'),
    ]);
    expect(results.some((result) => result.status === 'fulfilled')).toBe(true);
    expect(state.fineract.forecloseLoan).toHaveBeenCalledTimes(1);
    expect(
      state.providerTransfers.filter(
        (tx) => tx.fromSavingsAccountId === 'borrower',
      ),
    ).toHaveLength(1);
  });
  it('same quote and same idempotency key returns the existing settlement', async () => {
    const state = await setup();
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    const first = await state.confirm(quote, 'same-client-key-005');
    const retry = await state.confirm(quote, 'same-client-key-005');
    expect(retry.paymentId).toBe(first.paymentId);
    expect(state.fineract.forecloseLoan).toHaveBeenCalledTimes(1);
    expect(
      state.providerTransfers.filter(
        (tx) => tx.fromSavingsAccountId === 'borrower',
      ),
    ).toHaveLength(1);
    expect(state.auth.verifyTransactionPin).toHaveBeenCalledTimes(2);
    expect(state.auth.verifySmartOtp).toHaveBeenCalledTimes(2);
  });
  it('does not bypass PIN verification for a completed quote retry', async () => {
    const state = await setup();
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    await state.confirm(quote, 'completed-retry-auth-007');
    state.auth.verifyTransactionPin.mockRejectedValueOnce(
      new Error('PIN_REQUIRED'),
    );
    await expect(
      state.confirm(quote, 'completed-retry-auth-007'),
    ).rejects.toThrow('PIN_REQUIRED');
    expect(state.fineract.forecloseLoan).toHaveBeenCalledTimes(1);
    expect(
      state.providerTransfers.filter(
        (tx) => tx.fromSavingsAccountId === 'borrower',
      ),
    ).toHaveLength(1);
  });
  it('provider settled + local payout failure resumes immutable allocations without charging again', async () => {
    const state = await setup();
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    state.failPayout();
    const first = await state.confirm(quote);
    expect(first.allocationStatus).toBe('RECONCILIATION_REQUIRED');
    expect(
      state.investments.rows.find((row: any) => row.id === 'B').status,
    ).toBe('COMPLETED');
    const retry = await state.confirm(quote, 'payout-recovery-key-004');
    expect(retry.allocationStatus).toBe('COMPLETED');
    expect(state.fineract.forecloseLoan).toHaveBeenCalledTimes(1);
    expect(
      state.providerTransfers.filter(
        (tx) => tx.fromSavingsAccountId === 'borrower',
      ),
    ).toHaveLength(1);
    expect(
      state.providerTransfers.filter((tx) => tx.toSavingsAccountId === 'A'),
    ).toHaveLength(1);
    expect(state.balances.A + state.balances.B + state.balances.C).toBe(
      105_032_877,
    );
  });
  it('configured platform share is paid separately and included in recovery completion', async () => {
    const state = await setup({ platform: 20 });
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    const result = await state.confirm(quote);
    expect(result.allocationStatus).toBe('COMPLETED');
    expect(state.balances.platform).toBe(1_000_000);
    expect(
      state.balances.A +
        state.balances.B +
        state.balances.C +
        state.balances.platform,
    ).toBe(105_032_877);
    expect(
      Number(
        state.movements.rows
          .find((row: any) => row.type === 'EARLY_SETTLEMENT_FEE')
          .amount.toString(),
      ),
    ).toBe(1_000_000);
  });
  it('investor-requested settlement uses provider payoff with no early fee or investor compensation', async () => {
    const state = await setup();
    const requestId = 'isr-investor-request-1';
    const platformFeeAllocations = [
      { investorId: 'A', amount: 333_333 },
      { investorId: 'B', amount: 333_333 },
      { investorId: 'C', amount: 333_334 },
    ];
    const quote = await state.service.getInvestorRequestPayoffQuote(
      'borrower',
      'loan-1',
      requestId,
      {
        total: 1_000_000,
        allocations: platformFeeAllocations,
      },
    );
    expect(quote).toMatchObject({
      settlementInitiator: 'INVESTOR_REQUEST',
      earlySettlementFee: 0,
      totalPayoffAmount: 100_032_877,
      borrowerPlatformFee: 0,
      investorPlatformFeeTotal: 1_000_000,
      investorPlatformFeeAllocations: platformFeeAllocations,
    });
    const order: string[] = [];
    state.fineract.forecloseLoan.mockImplementation(
      async (_loan: string, input: any) => {
        order.push('foreclosure');
        const tx = {
          id: '142',
          externalId: input.externalId,
          amount: 100_032_877,
          principalPortion: 100_000_000,
          interestPortion: 32_877,
          penaltyChargesPortion: 0,
          feeChargesPortion: 0,
        };
        state.providerTransactions.push(tx);
        return tx;
      },
    );
    const result = await state.service.requestFullPayoff('borrower', 'loan-1', {
      quoteToken: quote.quoteToken,
      idempotencyKey: `INVESTOR_REQUEST:${requestId}`,
      smartOtp: '',
      transactionPin: '',
      settlementRequestId: requestId,
      verifiedSettlementConsent: true,
      beforeProviderSubmission: async () => {
        order.push('investor-platform-fee');
      },
    });
    expect(result).toMatchObject({
      success: true,
      paidAmount: 100_032_877,
      allocationStatus: 'COMPLETED',
    });
    expect(order).toEqual(['investor-platform-fee', 'foreclosure']);
    expect(state.payments.rows[0].earlySettlementFeeAmount.toString()).toBe(
      '0',
    );
    expect(state.payments.rows[0].payoffSnapshot).toMatchObject({
      settlementInitiator: 'INVESTOR_REQUEST',
      settlementRequestId: requestId,
      investorEarlySettlementPool: 0,
      investorPlatformFeeTotal: 1_000_000,
      investorPlatformFeeAllocations: platformFeeAllocations,
    });
    expect(state.balances.A + state.balances.B + state.balances.C).toBe(
      100_032_877,
    );
    expect(state.auth.verifyTransactionPin).not.toHaveBeenCalled();
    expect(state.auth.verifySmartOtp).not.toHaveBeenCalled();
  });
  it('uses outstanding ownership after unequal partial repayments', async () => {
    const state = await setup({ principal: 40_000_000 });
    for (const [id, original, returned] of [
      ['A', 80_000_000, 60_000_000],
      ['B', 15_000_000, 0],
      ['C', 5_000_000, 0],
    ] as const) {
      const investment = state.investments.rows.find(
        (row: any) => row.id === id,
      );
      investment.amount = toDecimal128(original);
      investment.principalReturned = toDecimal128(returned);
    }
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    await state.confirm(quote);
    expect(quote.earlySettlementFee).toBe(2_000_000);
    expect(
      state.payments.rows
        .filter((row: any) => row.type === 'INVESTOR_RETURN')
        .map((row: any) => Number(row.earlySettlementFeeAmount.toString())),
    ).toEqual([1_000_000, 750_000, 250_000]);
  });
  it.each(['CANCELLED', 'REFUNDED', 'FAILED'])(
    'does not allocate compensation to a fully refunded %s investment',
    async (status) => {
      const state = await setup({ principal: 50_000_000 });
      const [a, b, c] = state.investments.rows;
      a.amount = toDecimal128(50_000_000);
      a.refundedAmount = toDecimal128(50_000_000);
      a.status = status;
      b.amount = toDecimal128(30_000_000);
      c.amount = toDecimal128(20_000_000);
      const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
      await state.confirm(quote);
      const receipts = state.payments.rows.filter(
        (row: any) => row.type === 'INVESTOR_RETURN',
      );
      expect(receipts.map((row: any) => row.investmentId)).toEqual(['B', 'C']);
      expect(
        receipts.map((row: any) =>
          Number(row.earlySettlementFeeAmount.toString()),
        ),
      ).toEqual([1_500_000, 1_000_000]);
    },
  );
  it('fails closed when an investment principal ownership would be negative', async () => {
    const state = await setup({ principal: 40_000_000 });
    const a = state.investments.rows.find((row: any) => row.id === 'A');
    a.amount = toDecimal128(50_000_000);
    a.principalReturned = toDecimal128(60_000_000);
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    const result = await state.confirm(quote);
    expect(result.allocationStatus).toBe('RECONCILIATION_REQUIRED');
    expect(
      state.payments.rows.filter((row: any) => row.type === 'INVESTOR_RETURN'),
    ).toHaveLength(0);
  });
  it('recovers accounting already applied when receipt persistence was interrupted', async () => {
    const state = await setup();
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    await state.confirm(quote);
    const parent = state.payments.rows.find(
      (row: any) => row.type === 'REPAYMENT',
    );
    const payout = state.payments.rows.find(
      (row: any) => row.investmentId === 'A',
    );
    // Durable crash boundary: movement and investment update persisted; receipt did not.
    parent.allocationStatus = 'RECONCILIATION_REQUIRED';
    payout.status = 'PROCESSING';
    const totalBefore = state.investments.rows
      .find((row: any) => row.id === 'A')
      .totalReceived.toString();
    const result = await state.confirm(quote);
    expect(result.allocationStatus).toBe('COMPLETED');
    expect(
      state.investments.rows
        .find((row: any) => row.id === 'A')
        .totalReceived.toString(),
    ).toBe(totalBefore);
    expect(
      state.providerTransfers.filter((tx) => tx.toSavingsAccountId === 'A'),
    ).toHaveLength(1);
  });
  it('recovers when investor receipt creation fails after provider settlement', async () => {
    const state = await setup();
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    const create = state.payments.create;
    let failOnce = true;
    state.payments.create = async (data: any) => {
      if (failOnce && data.type === 'INVESTOR_RETURN') {
        failOnce = false;
        throw new Error('receipt persistence interrupted');
      }
      return create(data);
    };
    const first = await state.confirm(quote);
    expect(first.allocationStatus).toBe('RECONCILIATION_REQUIRED');
    const retry = await state.confirm(quote, 'receipt-recovery-key-006');
    expect(retry.allocationStatus).toBe('COMPLETED');
    expect(state.fineract.forecloseLoan).toHaveBeenCalledTimes(1);
    expect(
      state.providerTransfers.filter(
        (tx) => tx.fromSavingsAccountId === 'borrower',
      ),
    ).toHaveLength(1);
    expect(
      state.providerTransfers.filter((tx) => tx.toSavingsAccountId === 'A'),
    ).toHaveLength(1);
    expect(
      state.payments.rows.filter((row: any) => row.type === 'INVESTOR_RETURN'),
    ).toHaveLength(3);
    expect(state.balances.A + state.balances.B + state.balances.C).toBe(
      105_032_877,
    );
  });
  it('recovers provider closure when local repayment persistence was interrupted', async () => {
    const state = await setup();
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    await state.confirm(quote);
    const parent = state.payments.rows.find(
      (row: any) => row.type === 'REPAYMENT',
    );
    parent.status = 'PROCESSING';
    parent.principalAmount = null;
    parent.interestAmount = null;
    parent.fineractRepaymentTransactionId = null;
    parent.allocationStatus = 'RECONCILIATION_REQUIRED';
    const result = await state.confirm(quote);
    expect(result.allocationStatus).toBe('COMPLETED');
    expect(state.fineract.forecloseLoan).toHaveBeenCalledTimes(1);
    expect(
      state.providerTransfers.filter(
        (tx) => tx.fromSavingsAccountId === 'borrower',
      ),
    ).toHaveLength(1);
  });
  it('never resubmits uncertain foreclosure even when no provider transaction is visible', async () => {
    const state = await setup();
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    state.fineract.forecloseLoan.mockImplementation(async () => {
      throw new Error('provider connection lost after submission');
    });
    await expect(state.confirm(quote)).rejects.toMatchObject({
      code: 'FINANCIAL_TRANSFER_PENDING_RECONCILIATION',
    });
    jest.advanceTimersByTime(120001);
    await expect(state.confirm(quote)).rejects.toMatchObject({
      code: 'FINANCIAL_TRANSFER_PENDING_RECONCILIATION',
    });
    expect(state.fineract.forecloseLoan).toHaveBeenCalledTimes(1);
    expect(
      state.providerTransfers.filter(
        (tx) => tx.fromSavingsAccountId === 'borrower',
      ),
    ).toHaveLength(1);
  });
  it('requires fresh quote if a balance failure is retried after expiry', async () => {
    const state = await setup();
    state.balances.borrower = 1;
    const quote = await state.service.getPayoffQuote('borrower', 'loan-1');
    await expect(state.confirm(quote)).rejects.toMatchObject({
      code: 'INSUFFICIENT_BALANCE',
    });
    state.balances.borrower = 200_000_000;
    jest.advanceTimersByTime(120001);
    await expect(state.confirm(quote)).rejects.toMatchObject({
      code: 'PAYOFF_QUOTE_STALE',
    });
    expect(state.fineract.transferSavingsFunds).not.toHaveBeenCalled();
  });
});
