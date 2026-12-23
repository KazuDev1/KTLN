import { toDecimal128 } from '@common/utils/decimal.util';
import { FundingLifecycleService } from './funding-lifecycle.service';

const oneDay = 24 * 60 * 60 * 1000;

function query<T>(value: T | (() => T)) {
  const q: any = {
    exec: jest
      .fn()
      .mockImplementation(async () =>
        typeof value === 'function' ? (value as () => T)() : value,
      ),
    session: jest.fn(() => q),
    select: jest.fn(() => q),
    lean: jest.fn(() => q),
    sort: jest.fn(() => q),
    limit: jest.fn(() => q),
    distinct: jest.fn((field: string) => {
      q.exec = jest
        .fn()
        .mockImplementation(async () => [
          ...new Set(
            (
              (typeof value === 'function'
                ? (value as () => any[])()
                : value) as any[]
            ).map((item) => item[field]),
          ),
        ]);
      return q;
    }),
  };
  return q;
}

function createHarness(inputInvestments: any[] = []) {
  const loan: any = {
    id: 'loan-1',
    borrowerId: 'borrower-1',
    status: 'FUNDING',
    amount: toDecimal128(100_000_000),
    fundedAmount: toDecimal128(70_000_000),
    reservedFundingAmount: toDecimal128(0),
    fundingStartedAt: new Date(Date.now() - 10 * oneDay),
    fundingExpiresAt: new Date(Date.now() - oneDay),
    fundingDurationDays: 30,
    currency: 'VND',
    save: jest.fn().mockResolvedValue(undefined),
  };
  const investmentDocs = inputInvestments.map((investment, index) => ({
    id: investment.id ?? `investment-${index + 1}`,
    investorId: investment.investorId ?? `investor-${index + 1}`,
    loanId: loan.id,
    amount: toDecimal128(investment.amount),
    refundedAmount: toDecimal128(investment.refundedAmount ?? 0),
    status: investment.status ?? 'CONFIRMED',
    refundState: (investment.refundState ?? 'NONE') as string,
    sourceSavingsAccountId:
      investment.sourceSavingsAccountId ?? `savings-${index + 1}`,
    save: jest.fn().mockImplementation(async function (this: any) {
      return this;
    }),
  }));
  let batchDoc: any = null;
  const itemDocs: any[] = [];
  const matchStatus = (item: any, filter: any) => {
    if (!filter?.$or) return true;
    return filter.$or.some((rule: any) => {
      if (rule.status === 'PENDING') return item.status === 'PENDING';
      if (rule.status === 'FAILED')
        return (
          item.status === 'FAILED' && item.retryCount < rule.retryCount.$lt
        );
      if (rule.status === 'RECONCILIATION_REQUIRED')
        return item.status === 'RECONCILIATION_REQUIRED';
      if (rule.status === 'PROCESSING') return item.status === 'PROCESSING';
      return false;
    });
  };
  const itemModel: any = {
    find: jest.fn((filter: any = {}) => {
      const found = () =>
        itemDocs.filter(
          (item) =>
            (!filter.batchId || item.batchId === filter.batchId) &&
            matchStatus(item, filter),
        );
      const q = query(found);
      q.distinct = jest.fn((field: string) => {
        q.exec = jest
          .fn()
          .mockResolvedValue([...new Set(found().map((item) => item[field]))]);
        return q;
      });
      return q;
    }),
    findOne: jest.fn((filter: any) =>
      query(
        () =>
          itemDocs.find(
            (item) =>
              item.id === filter.id &&
              (!filter.status || item.status === filter.status),
          ) ?? null,
      ),
    ),
    findOneAndUpdate: jest.fn((filter: any, update: any) => {
      const item = itemDocs.find(
        (candidate) =>
          candidate.id === filter.id && matchStatus(candidate, filter),
      );
      if (!item) return query(null);
      Object.assign(item, update.$set ?? {});
      if (update.$inc?.retryCount) item.retryCount += update.$inc.retryCount;
      return query(item);
    }),
    updateOne: jest.fn((filter: any, update: any) => {
      const existing = itemDocs.find(
        (item) =>
          item.batchId === filter.batchId &&
          item.investmentId === filter.investmentId,
      );
      if (!existing && update.$setOnInsert)
        itemDocs.push({
          id: `refund-item-${itemDocs.length + 1}`,
          ...update.$setOnInsert,
          save: jest.fn().mockResolvedValue(undefined),
        });
      const target =
        itemDocs.find((item) => item.id === filter.id) ??
        itemDocs.find(
          (item) =>
            item.batchId === filter.batchId &&
            item.investmentId === filter.investmentId,
        );
      if (target) Object.assign(target, update.$set ?? {});
      return query({ modifiedCount: target ? 1 : 0 });
    }),
  };
  const batchModel: any = jest.fn().mockImplementation((value: any) => {
    batchDoc = {
      id: 'refund-batch-1',
      totalAmount: toDecimal128(0),
      refundedAmount: toDecimal128(0),
      failedAmount: toDecimal128(0),
      pendingAmount: toDecimal128(0),
      totalItems: 0,
      completedItems: 0,
      failedItems: 0,
      status: 'PENDING',
      save: jest.fn().mockResolvedValue(undefined),
      ...value,
    };
    return batchDoc;
  });
  batchModel.findOne = jest.fn((filter: any) =>
    query(
      filter.id
        ? batchDoc?.id === filter.id
          ? batchDoc
          : null
        : batchDoc?.loanId === filter.loanId &&
            batchDoc?.reason === filter.reason
          ? batchDoc
          : null,
    ),
  );
  batchModel.find = jest.fn(() => query(batchDoc ? [batchDoc] : []));
  const investmentModel: any = {
    find: jest.fn((filter: any = {}) =>
      query(() =>
        investmentDocs.filter(
          (item) =>
            item.loanId === filter.loanId &&
            (filter.status?.$in
              ? filter.status.$in.includes(item.status)
              : true),
        ),
      ),
    ),
    findOne: jest.fn((filter: any) =>
      query(() => investmentDocs.find((item) => item.id === filter.id) ?? null),
    ),
    updateOne: jest.fn((filter: any, update: any) => {
      const investment = investmentDocs.find((item) => item.id === filter.id);
      if (investment && investment.refundState !== 'REFUNDED')
        Object.assign(investment, update.$set ?? {});
      return query({ modifiedCount: investment ? 1 : 0 });
    }),
  };
  const loanModel: any = {
    find: jest.fn(() => query([])),
    findOne: jest.fn(() => query(loan)),
    findOneAndUpdate: jest.fn((_filter: any, update: any) => {
      Object.assign(loan, update.$set ?? {});
      if (update.$push) {
        for (const [key, value] of Object.entries(update.$push)) {
          loan[key] = [...(loan[key] ?? []), value];
        }
      }
      return query(loan);
    }),
    updateOne: jest.fn((_filter: any, update: any) => {
      Object.assign(loan, update.$set ?? {});
      return query({ modifiedCount: 1 });
    }),
  };
  const movementResults = new Map<string, number>();
  const movements: any = {
    get: jest.fn().mockResolvedValue(null),
    createPending: jest.fn().mockResolvedValue({ id: 'movement-pending' }),
    execute: jest.fn(async (key: string) => {
      const count = (movementResults.get(key) ?? 0) + 1;
      movementResults.set(key, count);
      if (key.endsWith(':investment-3') && count === 1)
        throw new Error('temporary transfer failure');
      return { completed: true, movement: { id: `movement-${key}` } };
    }),
  };
  const fineract: any = {
    getSettlementSavingsAccountId: jest.fn().mockReturnValue('settlement-1'),
    findClient: jest.fn().mockResolvedValue({ id: 'core-investor' }),
    getSavingsAccount: jest.fn(async (id: string) => ({
      id,
      clientId: id.startsWith('fallback-') ? 'other-client' : 'core-investor',
      active: id !== 'inactive-account',
      status: id === 'inactive-account' ? 'CLOSED' : 'ACTIVE',
      currencyCode: 'VND',
    })),
    verifySavingsAccountOwnership: jest.fn().mockResolvedValue(true),
  };
  const transactionManager = {
    runInTransaction: jest.fn(async (callback: (session: any) => unknown) =>
      callback({}),
    ),
  };
  const capacity = {
    releaseApplication: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
  };
  const banking = {
    getDefaultBankAccount: jest.fn(async (investorId: string) => ({
      id: `fallback-${investorId}`,
    })),
  };
  const notifications = { createOnce: jest.fn().mockResolvedValue({}) };
  const settings = {
    getFundingPolicy: jest.fn().mockResolvedValue({
      fundingDurationDays: 30,
      allowFundingExtension: true,
    }),
  };
  const auditLogs = { create: jest.fn().mockResolvedValue({}) };
  const service: any = new FundingLifecycleService(
    loanModel,
    investmentModel,
    batchModel,
    itemModel,
    auditLogs as any,
    transactionManager as any,
    capacity as any,
    movements,
    fineract,
    banking as any,
    notifications as any,
    settings as any,
  );
  return {
    service,
    loan,
    loanModel,
    investmentDocs,
    itemDocs,
    batchModel,
    itemModel,
    movements,
    fineract,
    capacity,
    notifications,
    auditLogs,
    settings,
  };
}

describe('FundingLifecycleService', () => {
  describe('cancelled signing rounds', () => {
    function cancelledRound(signingStatus: 'EXPIRED' | 'DECLINED') {
      const harness = createHarness([
        { investorId: 'same-lender', amount: 60_000_000 },
        { investorId: 'same-lender', amount: 40_000_000 },
      ]);
      Object.assign(harness.loan, {
        contractFlowVersion: 2,
        fundedAmount: harness.loan.amount,
        status: 'FUNDED',
        signingStatus,
      });
      for (const item of harness.investmentDocs) {
        Object.assign(item, {
          fundingPath: 'CUSTODY',
          fundingState: 'CONFIRMED',
        });
      }
      harness.service.contracts = {
        findOne: jest.fn(() => query({ status: 'CANCELLED', signingStatus })),
      };
      return harness;
    }

    it.each(['EXPIRED', 'DECLINED'] as const)(
      'returns each position once on %s',
      async (status) => {
        const harness = cancelledRound(status);
        const reason = 'SIGNING_' + status;
        const first = await harness.service.cancelUnsignedAgreement(
          'loan-1',
          reason,
        );
        const second = await harness.service.cancelUnsignedAgreement(
          'loan-1',
          reason,
        );
        expect(second.id).toBe(first.id);
        expect(harness.loan).toMatchObject({
          status: 'STOPPED',
          cancellationReason: reason,
        });
        expect(harness.capacity.releaseApplication).toHaveBeenCalledTimes(1);
        expect(harness.movements.execute).toHaveBeenCalledTimes(2);
        expect(harness.itemDocs).toHaveLength(2);
        expect(harness.investmentDocs).toEqual([
          expect.objectContaining({
            contractStatus: 'CANCELLED',
            refundState: 'REFUNDED',
          }),
          expect.objectContaining({
            contractStatus: 'CANCELLED',
            refundState: 'REFUNDED',
          }),
        ]);
        expect(Number(first.refundedAmount.toString())).toBe(100_000_000);
        expect(Number(harness.loan.fundedAmount.toString())).toBe(0);
      },
    );

    it.each([
      { signingStatus: 'SIGNED' },
      { signingStatus: 'PENDING' },
      { disbursementStatus: 'PROCESSING' },
      { fineractPayoutStatus: 'COMPLETED' },
      { contractFlowVersion: 1 },
    ])('rejects a refund conflicting with %j', async (state) => {
      const harness = cancelledRound('DECLINED');
      Object.assign(harness.loan, state);
      await expect(
        harness.service.cancelUnsignedAgreement('loan-1', 'SIGNING_DECLINED'),
      ).rejects.toThrow();
      expect(harness.movements.execute).not.toHaveBeenCalled();
      expect(harness.loan.status).toBe('FUNDED');
    });

    it('requires the latest agreement to have the same persisted cancellation', async () => {
      const harness = cancelledRound('EXPIRED');
      harness.service.contracts.findOne.mockReturnValue(
        query({ status: 'ACTIVE', signingStatus: 'SIGNED' }),
      );
      await expect(
        harness.service.cancelUnsignedAgreement('loan-1', 'SIGNING_EXPIRED'),
      ).rejects.toThrow();
      expect(harness.batchModel).not.toHaveBeenCalled();
    });
  });

  it('atomically cancels a partial loan at its snapshotted deadline and creates one completed empty batch', async () => {
    const harness = createHarness();
    harness.loanModel.find.mockReturnValueOnce(query([{ id: 'loan-1' }]));
    await harness.service.expireDueLoans(new Date());
    expect(harness.loan.status).toBe('STOPPED');
    expect(harness.loan.cancellationReason).toBe('FUNDING_EXPIRED');
    expect(harness.batchModel).toHaveBeenCalledWith(
      expect.objectContaining({ loanId: 'loan-1', reason: 'FUNDING_EXPIRED' }),
    );
    expect(harness.capacity.releaseApplication).toHaveBeenCalledTimes(1);
    expect(harness.capacity.releaseApplication).toHaveBeenCalledWith('loan-1', {
      session: expect.any(Object),
    });
  });

  it('does not cancel a loan whose funding target was already reached', async () => {
    const harness = createHarness();
    harness.loanModel.find.mockReturnValueOnce(query([]));
    await harness.service.expireDueLoans(new Date());
    expect(harness.loan.status).toBe('FUNDING');
    expect(harness.loanModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('promotes a fully funded stale expiry candidate to FUNDED without creating refunds', async () => {
    const harness = createHarness();
    harness.loan.fundedAmount = toDecimal128(100_000_000);
    await harness.service.cancelWithRefundBatch(
      'loan-1',
      'FUNDING_EXPIRED',
      'SYSTEM',
      'deadline reconciliation',
      new Date(),
    );
    expect(harness.loan.status).toBe('FUNDED');
    expect(harness.batchModel).not.toHaveBeenCalled();
    expect(harness.capacity.releaseApplication).not.toHaveBeenCalled();
  });

  it('defers expiry cancellation while an investment reserve is processing', async () => {
    const harness = createHarness();
    harness.loan.reservedFundingAmount = toDecimal128(5_000_000);
    harness.loanModel.find.mockReturnValueOnce(query([{ id: 'loan-1' }]));
    await harness.service.expireDueLoans(new Date());
    expect(harness.loan.status).toBe('FUNDING');
    expect(harness.batchModel).not.toHaveBeenCalled();
    expect(harness.capacity.releaseApplication).not.toHaveBeenCalled();
  });

  it('creates one stable refund item for each committed investment and totals only unrefunded principal', async () => {
    const harness = createHarness([
      { id: 'investment-1', amount: 30_000_000 },
      { id: 'investment-2', amount: 20_000_000 },
      { id: 'investment-3', amount: 20_000_000 },
    ]);
    const batch = await harness.service.ensureRefundBatch(
      harness.loan,
      'FUNDING_EXPIRED',
      {},
    );
    expect(Number(batch.totalAmount.toString())).toBe(70_000_000);
    expect(Number(batch.pendingAmount.toString())).toBe(70_000_000);
    expect(batch.totalItems).toBe(3);
    expect(harness.itemDocs.map((item) => item.externalReference)).toEqual([
      'FUNDING_REFUND:loan-1:investment-1',
      'FUNDING_REFUND:loan-1:investment-2',
      'FUNDING_REFUND:loan-1:investment-3',
    ]);
    expect(
      harness.investmentDocs.every(
        (investment) =>
          investment.status === 'CANCELLED' &&
          investment.refundState === 'PENDING',
      ),
    ).toBe(true);
  });

  it('sends each refund with a stable reference and only retries the failed investor item', async () => {
    const harness = createHarness([
      { id: 'investment-1', amount: 30_000_000 },
      { id: 'investment-2', amount: 20_000_000 },
      { id: 'investment-3', amount: 20_000_000 },
    ]);
    const batch = await harness.service.ensureRefundBatch(
      harness.loan,
      'FUNDING_EXPIRED',
      {},
    );
    await harness.service.processBatch(batch, false);
    expect(harness.itemDocs.map((item) => item.status)).toEqual([
      'COMPLETED',
      'COMPLETED',
      'FAILED',
    ]);
    expect(batch.status).toBe('PARTIALLY_FAILED');
    expect(Number(batch.refundedAmount.toString())).toBe(50_000_000);
    expect(Number(batch.failedAmount.toString())).toBe(20_000_000);

    await harness.service.processBatch(batch, false);
    expect(
      harness.movements.execute.mock.calls.map(([key]: [string]) => key),
    ).toEqual([
      'FUNDING_REFUND:loan-1:investment-1',
      'FUNDING_REFUND:loan-1:investment-2',
      'FUNDING_REFUND:loan-1:investment-3',
      'FUNDING_REFUND:loan-1:investment-3',
    ]);
    expect(harness.itemDocs.map((item) => item.status)).toEqual([
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
    ]);
    expect(batch.status).toBe('COMPLETED');
    expect(Number(batch.refundedAmount.toString())).toBe(70_000_000);
  });

  it('reuses one batch and item for duplicate worker/cancel retries', async () => {
    const harness = createHarness([{ id: 'investment-1', amount: 70_000_000 }]);
    const first = await harness.service.cancelFunding(
      'loan-1',
      'staff-1',
      'manual test cancellation',
    );
    const second = await harness.service.cancelFunding(
      'loan-1',
      'staff-1',
      'manual test cancellation',
    );
    expect(first.id).toBe(second.id);
    expect(harness.batchModel).toHaveBeenCalledTimes(1);
    expect(harness.itemDocs).toHaveLength(1);
    expect(harness.capacity.releaseApplication).toHaveBeenCalledTimes(1);
  });

  it('manual cancellation creates a required refund batch and returns custody principal to zero', async () => {
    const harness = createHarness([{ id: 'investment-1', amount: 70_000_000 }]);
    const batch = await harness.service.cancelFunding(
      'loan-1',
      'staff-1',
      'manual test cancellation',
    );
    expect(harness.loan.status).toBe('STOPPED');
    expect(batch.reason).toBe('ADMIN_CANCELLED');
    expect(batch.status).toBe('COMPLETED');
    expect(Number(batch.totalAmount.toString())).toBe(70_000_000);
    expect(Number(batch.refundedAmount.toString())).toBe(70_000_000);
    expect(Number(harness.loan.fundedAmount.toString())).toBe(0);
    expect(harness.movements.createPending).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 70_000_000,
        fromSavingsAccountId: 'settlement-1',
        type: 'INVESTMENT_REFUND',
      }),
    );
  });

  it('uses an eligible owned fallback account when the investment source is inactive', async () => {
    const harness = createHarness([
      {
        id: 'investment-1',
        amount: 50_000_000,
        sourceSavingsAccountId: 'inactive-account',
      },
    ]);
    const batch = await harness.service.ensureRefundBatch(
      harness.loan,
      'FUNDING_EXPIRED',
      {},
    );
    await harness.service.processBatch(batch, false);
    expect(harness.itemDocs[0].destinationAccountId).toBe(
      'fallback-investor-1',
    );
    expect(harness.fineract.verifySavingsAccountOwnership).toHaveBeenCalledWith(
      'core-investor',
      'fallback-investor-1',
    );
    expect(harness.itemDocs[0].status).toBe('COMPLETED');
  });

  it('marks refund reconciliation when neither source nor fallback is owned and active', async () => {
    const harness = createHarness([
      {
        id: 'investment-1',
        amount: 50_000_000,
        sourceSavingsAccountId: 'inactive-account',
      },
    ]);
    harness.fineract.verifySavingsAccountOwnership.mockResolvedValue(false);
    const batch = await harness.service.ensureRefundBatch(
      harness.loan,
      'FUNDING_EXPIRED',
      {},
    );
    await harness.service.processBatch(batch, false);
    expect(harness.itemDocs[0].status).toBe('RECONCILIATION_REQUIRED');
    expect(harness.investmentDocs[0].status).toBe('CANCELLED');
    expect(harness.investmentDocs[0].refundState).toBe(
      'RECONCILIATION_REQUIRED',
    );
    expect(batch.status).toBe('RECONCILIATION_REQUIRED');
    expect(harness.movements.execute).not.toHaveBeenCalled();
  });

  it('does not duplicate a completed provider transfer after a backend timeout', async () => {
    const harness = createHarness([{ id: 'investment-1', amount: 50_000_000 }]);
    harness.movements.execute.mockRejectedValueOnce(
      new Error('backend timed out after provider success'),
    );
    harness.movements.get.mockImplementation(async (key: string) =>
      key.startsWith('FUNDING_REFUND:')
        ? { id: 'movement-already-completed', status: 'COMPLETED' }
        : null,
    );
    const batch = await harness.service.ensureRefundBatch(
      harness.loan,
      'FUNDING_EXPIRED',
      {},
    );
    await harness.service.processBatch(batch, false);
    await harness.service.processBatch(batch, false);
    expect(harness.movements.execute).toHaveBeenCalledTimes(1);
    expect(harness.itemDocs[0].status).toBe('COMPLETED');
    expect(harness.investmentDocs[0].status).toBe('CANCELLED');
    expect(harness.investmentDocs[0].refundState).toBe('REFUNDED');
    expect(harness.itemDocs[0].movementId).toBe('movement-already-completed');
    expect(Number(harness.loan.fundedAmount.toString())).toBe(20_000_000);
  });

  it('extends only the expiry timestamp and audits the staff reason', async () => {
    const harness = createHarness();
    const oldExpiresAt = new Date(harness.loan.fundingExpiresAt);
    const initialFundingStartedAt = harness.loan.fundingStartedAt;
    await harness.service.extendFunding(
      'loan-1',
      7,
      'Investor commitments pending',
      'staff-1',
    );
    expect(harness.loan.fundingExpiresAt.getTime()).toBe(
      oldExpiresAt.getTime() + 7 * oneDay,
    );
    expect(harness.loan.fundingStartedAt).toEqual(initialFundingStartedAt);
    expect(harness.loan.fundingExtensionHistory[0]).toMatchObject({
      oldExpiresAt,
      additionalDays: 7,
      staffId: 'staff-1',
      reason: 'Investor commitments pending',
    });
    expect(harness.auditLogs.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'LOAN_FUNDING_EXTENDED' }),
    );
  });

  it('blocks extension when refunds have started or the funding policy disables it', async () => {
    const harness = createHarness();
    harness.loan.refundStartedAt = new Date();
    await expect(
      harness.service.extendFunding('loan-1', 7, 'reason', 'staff-1'),
    ).rejects.toThrow();
    harness.loan.refundStartedAt = null;
    harness.loan.refundBatchId = 'existing-batch';
    await expect(
      harness.service.extendFunding('loan-1', 7, 'reason', 'staff-1'),
    ).rejects.toThrow();
    harness.loan.refundBatchId = null;
    harness.settings.getFundingPolicy.mockResolvedValueOnce({
      fundingDurationDays: 30,
      allowFundingExtension: false,
    });
    await expect(
      harness.service.extendFunding('loan-1', 7, 'reason', 'staff-1'),
    ).rejects.toThrow();
  });

  it('does not allow loan cancellation while investment reserves are processing', async () => {
    const harness = createHarness();
    harness.loan.reservedFundingAmount = toDecimal128(5_000_000);
    await expect(
      harness.service.cancelFunding('loan-1', 'staff-1', 'manual cancellation'),
    ).rejects.toThrow();
    expect(harness.loan.status).toBe('FUNDING');
  });
});

describe('staff funding summary', () => {
  it('provides authoritative amounts, distinct investors and cancellation guards', async () => {
    const harness = createHarness([
      { investorId: 'same-investor', amount: 40000000 },
      { investorId: 'same-investor', amount: 30000000 },
    ]);
    const summary = await harness.service.staffSummary(harness.loan);
    expect(summary).toMatchObject({
      targetAmount: 100000000,
      fundedAmount: 70000000,
      remainingAmount: 30000000,
      percentage: 70,
      investorCount: 1,
      canExtend: true,
      canCancel: true,
      refund: null,
    });
    harness.loan.reservedFundingAmount = toDecimal128(1000000);
    expect((await harness.service.staffSummary(harness.loan)).canCancel).toBe(
      false,
    );
    harness.loan.refundStartedAt = new Date();
    expect((await harness.service.staffSummary(harness.loan)).canExtend).toBe(
      false,
    );
  });
  it('does not convert missing funding amounts into zero', async () => {
    const harness = createHarness();
    harness.loan.fundedAmount = null;
    expect(await harness.service.staffSummary(harness.loan)).toMatchObject({
      fundedAmount: null,
      remainingAmount: null,
      percentage: null,
      canCancel: false,
    });
  });
});
