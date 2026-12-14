import { DEFAULT_OVERDUE_CONFIGURATION } from '@modules/system-settings/overdue-policy.types';
import { OverdueServicingService } from './overdue-servicing.service';

function query<T>(value: T) {
  const chain: any = {
    sort: jest.fn(() => chain),
    lean: jest.fn(() => chain),
    exec: jest.fn().mockResolvedValue(value),
  };
  return chain;
}

function dynamicQuery<T>(factory: () => T) {
  const chain: any = {
    sort: jest.fn(() => chain),
    lean: jest.fn(() => chain),
    exec: jest.fn().mockImplementation(async () => factory()),
  };
  return chain;
}

function matches(filter: any, row: any): boolean {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === '$or') {
      return (expected as any[]).some((candidate) => matches(candidate, row));
    }
    if (expected && typeof expected === 'object' && '$in' in expected) {
      return (expected as any).$in.includes(row[key]);
    }
    if (expected && typeof expected === 'object' && '$gt' in expected) {
      return Number(row[key]) > Number((expected as any).$gt);
    }
    if (expected && typeof expected === 'object' && '$lt' in expected) {
      if (key === 'postingAt') {
        return (
          row.postingAt &&
          new Date(row.postingAt).getTime() <
            new Date((expected as any).$lt).getTime()
        );
      }
      return Number(row[key]) < Number((expected as any).$lt);
    }
    if (expected instanceof Date) {
      return new Date(row[key]).getTime() === expected.getTime();
    }
    return row[key] === expected;
  });
}

function createLedgerHarness(initialRows: any[]) {
  const rows = initialRows.map((row) => ({ ...row }));
  const ledger = {
    find: jest.fn((filter: any) =>
      dynamicQuery(() => rows.filter((row) => matches(filter, row))),
    ),
    exists: jest.fn((filter: any) =>
      dynamicQuery(() => rows.some((row) => matches(filter, row))),
    ),
    findOneAndUpdate: jest.fn((filter: any, update: any) =>
      dynamicQuery(() => {
        let row = rows.find((candidate) => matches(filter, candidate));
        if (!row && update?.$setOnInsert) {
          row = {
            ...filter,
            ...update.$setOnInsert,
            ...(update.$set ?? {}),
            id: `ledger-${rows.length + 1}`,
          };
          rows.push(row);
        } else if (row && update?.$set) {
          Object.assign(row, update.$set);
        }
        return row ? { ...row } : null;
      }),
    ),
    updateOne: jest.fn((filter: any, update: any) =>
      dynamicQuery(() => {
        const row = rows.find((candidate) => matches(filter, candidate));
        if (row && update?.$set) Object.assign(row, update.$set);
        return { modifiedCount: row ? 1 : 0 };
      }),
    ),
  };
  return { ledger, rows };
}

function createDemoOverdueFixture() {
  const asOf = new Date('2026-01-04T12:00:00.000Z');
  const externalId = 'overdue:loan-demo-overdue:core-demo-overdue:1:2026-01-04';
  const staleRow = {
    id: 'ledger-demo-overdue',
    loanId: 'loan-demo-overdue',
    borrowerId: 'borrower-demo',
    installmentNumber: 1,
    asOfDate: new Date('2026-01-04T00:00:00.000Z'),
    startDate: new Date('2026-01-01T00:00:00.000Z'),
    endDate: new Date('2026-01-04T00:00:00.000Z'),
    overdueDays: 3,
    accrualDays: 3,
    calculationBase: 899_754,
    originalOverdueBase: 899_754,
    applicableRate: 0.216,
    lateInterestRate: 0.1,
    overduePrincipalInterest: 0,
    lateInterestOnUnpaidInterest: 0,
    overduePrincipalInterestExact: 0,
    lateInterestOnUnpaidInterestExact: 0,
    accruedAmount: 0,
    accruedDelta: 0,
    legalCap: 0,
    configuredCap: 899_754,
    capped: false,
    paidAmount: 0,
    outstandingAmount: 0,
    ruleVersion: DEFAULT_OVERDUE_CONFIGURATION.tierRuleVersion,
    legalPolicyVersion: DEFAULT_OVERDUE_CONFIGURATION.legalPolicyVersion,
    tierId: 'tier-1',
    collectionStatus: 'PROJECTED',
    postingAt: null,
    postedAmount: 0,
    fineractExternalId: externalId,
    fineractChargeId: null,
  };
  const harness = createLedgerHarness([staleRow]);
  const providerCharges: any[] = [];
  const fineract = {
    listLoanCharges: jest.fn().mockImplementation(async () => providerCharges),
    getOverdueChargeId: jest.fn().mockReturnValue('2'),
    listCharges: jest
      .fn()
      .mockResolvedValue([
        { id: 2, penalty: true, active: true, chargeAppliesTo: 'Loan' },
      ]),
    createLoanCharge: jest
      .fn()
      .mockImplementation(async (_loanId: string, payload: any) => {
        const charge = {
          id: 200,
          penalty: true,
          ...payload,
          amountOutstanding: payload.amount,
        };
        providerCharges.push(charge);
        return charge;
      }),
  };
  const service = new OverdueServicingService(
    harness.ledger as any,
    { getOverdueConfiguration: jest.fn() } as any,
    { applyTierTransition: jest.fn() } as any,
    { createOnce: jest.fn() } as any,
    fineract as any,
  );
  const loan: any = {
    id: 'loan-demo-overdue',
    borrowerId: 'borrower-demo',
    fineractLoanId: 'core-demo-overdue',
    status: 'OVERDUE',
    repaymentStatus: 'ACTIVE',
    annualInterestRate: 14.4,
    overduePolicySnapshot: DEFAULT_OVERDUE_CONFIGURATION,
    overdueAccrualEffectiveAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  const coreLoan: any = {
    repaymentSchedule: {
      periods: [
        {
          period: 1,
          dueDate: [2026, 1, 1],
          principalDue: 779_754,
          interestDue: 120_000,
          principalPaid: 0,
          interestPaid: 0,
        },
      ],
    },
  };
  return { asOf, harness, fineract, service, loan, coreLoan };
}

describe('OverdueServicingService', () => {
  it('keeps legacy loan snapshots enabled and does not replace them with current settings', async () => {
    const legacySnapshot: any = {
      ...DEFAULT_OVERDUE_CONFIGURATION,
      tiers: DEFAULT_OVERDUE_CONFIGURATION.tiers.map((tier) => ({ ...tier })),
    };
    delete legacySnapshot.enabled;
    delete legacySnapshot.penaltyEnabled;
    delete legacySnapshot.revision;
    const policies = {
      getOverdueConfiguration: jest.fn(),
      getOverdueConfigurationByVersion: jest.fn(),
    };
    const service = new OverdueServicingService(
      {} as any,
      policies as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const result = await service.configurationForLoan({
      overduePolicySnapshot: legacySnapshot,
    } as any);

    expect(result).toMatchObject({
      revision: 1,
      enabled: true,
      penaltyEnabled: true,
    });
    expect(policies.getOverdueConfiguration).not.toHaveBeenCalled();
    expect(policies.getOverdueConfigurationByVersion).not.toHaveBeenCalled();
  });

  it('retries projected Fineract charges after the installment has been paid', async () => {
    const externalId = 'overdue:loan-1:core-loan-1:1:2026-01-02';
    const pendingCharge = {
      id: 'ledger-1',
      loanId: 'loan-1',
      borrowerId: 'borrower-1',
      installmentNumber: 1,
      asOfDate: new Date('2026-01-02T00:00:00.000Z'),
      accruedDelta: 10,
      accruedAmount: 10,
      overduePrincipalInterest: 10,
      lateInterestOnUnpaidInterest: 0,
      overduePrincipalInterestExact: 10,
      lateInterestOnUnpaidInterestExact: 0,
      accrualDays: 1,
      originalOverdueBase: 1_100_000,
      collectionStatus: 'PROJECTED',
      fineractExternalId: externalId,
    };
    const ledger = {
      find: jest
        .fn()
        .mockReturnValueOnce(query([pendingCharge]))
        .mockReturnValueOnce(query([pendingCharge])),
      exists: jest.fn(() => query(true)),
      findOneAndUpdate: jest.fn(() =>
        query({ ...pendingCharge, collectionStatus: 'POSTING' }),
      ),
      updateOne: jest.fn(() => query({ modifiedCount: 1 })),
    };
    const fineract = {
      listLoanCharges: jest.fn().mockResolvedValue([]),
      getOverdueChargeId: jest.fn().mockReturnValue('2'),
      listCharges: jest
        .fn()
        .mockResolvedValue([{ id: 2, penalty: true, active: true }]),
      createLoanCharge: jest.fn().mockResolvedValue({
        id: 200,
        externalId,
        amount: 10,
        amountOutstanding: 10,
      }),
    };
    const service = new OverdueServicingService(
      ledger as any,
      { getOverdueConfiguration: jest.fn() } as any,
      { applyTierTransition: jest.fn() } as any,
      { createOnce: jest.fn() } as any,
      fineract as any,
    );
    const loan: any = {
      id: 'loan-1',
      borrowerId: 'borrower-1',
      fineractLoanId: 'core-loan-1',
      status: 'OVERDUE',
      repaymentStatus: 'DEFAULTED',
      annualInterestRate: 12,
      overduePolicySnapshot: DEFAULT_OVERDUE_CONFIGURATION,
      overdueAccrualEffectiveAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    const coreLoan: any = {
      repaymentSchedule: {
        periods: [
          {
            period: 1,
            dueDate: [2026, 1, 1],
            principalDue: 1_000_000,
            interestDue: 100_000,
            principalPaid: 1_000_000,
            interestPaid: 100_000,
          },
        ],
      },
    };

    const projection = await service.reconcile(
      loan,
      coreLoan,
      new Date('2026-01-03T12:00:00.000Z'),
    );

    expect(projection.remainingOverdueCharges).toBe(10);
    expect(projection.unpostedOverdueCharges).toBe(10);
    expect(fineract.createLoanCharge).toHaveBeenCalledWith('core-loan-1', {
      chargeId: '2',
      amount: 10,
      dueDate: '1 January 2026',
      externalId,
      expectedInstallmentNumber: 1,
    });
    expect(ledger.updateOne).toHaveBeenCalledWith(
      { id: 'ledger-1', collectionStatus: 'POSTING' },
      expect.objectContaining({
        $set: expect.objectContaining({
          collectionStatus: 'POSTED',
          fineractChargeId: 200,
          outstandingAmount: 10,
        }),
      }),
    );
  });

  it('uses an explicitly configured charge when Fineract hides its definition from list reads', async () => {
    const externalId = 'overdue:loan-1:core-loan-1:1:2026-01-02';
    const pendingCharge = {
      id: 'ledger-1',
      loanId: 'loan-1',
      borrowerId: 'borrower-1',
      installmentNumber: 1,
      asOfDate: new Date('2026-01-02T00:00:00.000Z'),
      accruedDelta: 10,
      accruedAmount: 10,
      overduePrincipalInterest: 10,
      lateInterestOnUnpaidInterest: 0,
      overduePrincipalInterestExact: 10,
      lateInterestOnUnpaidInterestExact: 0,
      accrualDays: 1,
      originalOverdueBase: 1_100_000,
      collectionStatus: 'PROJECTED',
      fineractExternalId: externalId,
    };
    const ledger = {
      find: jest
        .fn()
        .mockReturnValueOnce(query([pendingCharge]))
        .mockReturnValueOnce(query([pendingCharge])),
      exists: jest.fn(() => query(true)),
      findOneAndUpdate: jest.fn(() =>
        query({ ...pendingCharge, collectionStatus: 'POSTING' }),
      ),
      updateOne: jest.fn(() => query({ modifiedCount: 1 })),
    };
    const fineract = {
      listLoanCharges: jest.fn().mockResolvedValue([]),
      getOverdueChargeId: jest.fn().mockReturnValue('2'),
      listCharges: jest.fn().mockResolvedValue([]),
      createLoanCharge: jest.fn().mockResolvedValue({
        id: 200,
        externalId,
        amount: 10,
        amountOutstanding: 10,
      }),
    };
    const service = new OverdueServicingService(
      ledger as any,
      { getOverdueConfiguration: jest.fn() } as any,
      { applyTierTransition: jest.fn() } as any,
      { createOnce: jest.fn() } as any,
      fineract as any,
    );
    const loan: any = {
      id: 'loan-1',
      borrowerId: 'borrower-1',
      fineractLoanId: 'core-loan-1',
      status: 'OVERDUE',
      repaymentStatus: 'ACTIVE',
      annualInterestRate: 12,
      overduePolicySnapshot: DEFAULT_OVERDUE_CONFIGURATION,
      overdueAccrualEffectiveAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    const coreLoan: any = {
      repaymentSchedule: {
        periods: [
          {
            period: 1,
            dueDate: [2026, 1, 1],
            principalDue: 1_000_000,
            interestDue: 100_000,
            principalPaid: 1_000_000,
            interestPaid: 100_000,
          },
        ],
      },
    };

    await service.reconcile(
      loan,
      coreLoan,
      new Date('2026-01-03T12:00:00.000Z'),
    );

    expect(fineract.createLoanCharge).toHaveBeenCalledWith('core-loan-1', {
      chargeId: '2',
      amount: 10,
      dueDate: '1 January 2026',
      externalId,
      expectedInstallmentNumber: 1,
    });
  });

  it('recognizes an already-confirmed Fineract penalty on retry and does not create a duplicate', async () => {
    const externalId = 'overdue:loan-1:core-loan-1:1:2026-01-02';
    const postedCharge = {
      id: 200,
      externalId,
      amount: 10,
      amountOutstanding: 10,
      penalty: true,
    };
    const pendingCharge = {
      id: 'ledger-1',
      loanId: 'loan-1',
      borrowerId: 'borrower-1',
      installmentNumber: 1,
      asOfDate: new Date('2026-01-02T00:00:00.000Z'),
      accruedDelta: 10,
      accruedAmount: 10,
      overduePrincipalInterest: 10,
      lateInterestOnUnpaidInterest: 0,
      overduePrincipalInterestExact: 10,
      lateInterestOnUnpaidInterestExact: 0,
      accrualDays: 1,
      originalOverdueBase: 1_100_000,
      collectionStatus: 'POSTING',
      fineractExternalId: externalId,
    };
    const ledger = {
      find: jest
        .fn()
        .mockReturnValueOnce(query([pendingCharge]))
        .mockReturnValueOnce(query([pendingCharge])),
      exists: jest.fn(() => query(true)),
      findOneAndUpdate: jest.fn(() => query(pendingCharge)),
      updateOne: jest.fn(() => query({ modifiedCount: 1 })),
    };
    const fineract = {
      listLoanCharges: jest.fn().mockResolvedValue([postedCharge]),
      getOverdueChargeId: jest.fn().mockReturnValue('2'),
      listCharges: jest.fn(),
      createLoanCharge: jest.fn(),
    };
    const service = new OverdueServicingService(
      ledger as any,
      { getOverdueConfiguration: jest.fn() } as any,
      { applyTierTransition: jest.fn() } as any,
      { createOnce: jest.fn() } as any,
      fineract as any,
    );
    const loan: any = {
      id: 'loan-1',
      borrowerId: 'borrower-1',
      fineractLoanId: 'core-loan-1',
      status: 'OVERDUE',
      repaymentStatus: 'ACTIVE',
      annualInterestRate: 12,
      overduePolicySnapshot: DEFAULT_OVERDUE_CONFIGURATION,
      overdueAccrualEffectiveAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    const coreLoan: any = {
      repaymentSchedule: {
        periods: [
          {
            period: 1,
            dueDate: [2026, 1, 1],
            principalDue: 1_000_000,
            interestDue: 100_000,
            principalPaid: 1_000_000,
            interestPaid: 100_000,
          },
        ],
      },
    };

    await service.reconcile(
      loan,
      coreLoan,
      new Date('2026-01-03T12:00:00.000Z'),
    );

    expect(fineract.createLoanCharge).not.toHaveBeenCalled();
    expect(ledger.updateOne).toHaveBeenCalledWith(
      { id: 'ledger-1' },
      expect.objectContaining({
        $set: expect.objectContaining({
          fineractChargeId: 200,
          collectionStatus: 'POSTED',
        }),
      }),
    );
  });

  it('does not post penalty accruals or apply tier transitions when disabled in the loan snapshot', async () => {
    const pendingCharge = {
      id: 'ledger-pending',
      loanId: 'loan-1',
      borrowerId: 'borrower-1',
      installmentNumber: 1,
      asOfDate: new Date('2026-01-02T00:00:00.000Z'),
      accruedDelta: 10,
      accruedAmount: 10,
      overduePrincipalInterest: 10,
      lateInterestOnUnpaidInterest: 0,
      overduePrincipalInterestExact: 10,
      lateInterestOnUnpaidInterestExact: 0,
      accrualDays: 1,
      originalOverdueBase: 1_100_000,
      collectionStatus: 'PROJECTED',
      fineractExternalId: 'overdue:loan-1:core-loan-1:1:2026-01-02',
    };
    const ledger = {
      find: jest
        .fn()
        .mockReturnValueOnce(query([]))
        .mockReturnValueOnce(query([pendingCharge])),
      exists: jest.fn(() => query(false)),
      findOneAndUpdate: jest.fn(() =>
        query({
          ...pendingCharge,
          collectionStatus: 'PROJECTED',
          accruedDelta: 0,
        }),
      ),
      updateOne: jest.fn(() => query({ modifiedCount: 1 })),
    };
    const fineract = {
      listLoanCharges: jest.fn().mockResolvedValue([]),
      getOverdueChargeId: jest.fn().mockReturnValue('2'),
      listCharges: jest
        .fn()
        .mockResolvedValue([{ id: 2, penalty: true, active: true }]),
      createLoanCharge: jest.fn(),
    };
    const scores = { applyTierTransition: jest.fn() };
    const service = new OverdueServicingService(
      ledger as any,
      { getOverdueConfiguration: jest.fn() } as any,
      scores as any,
      { createOnce: jest.fn() } as any,
      fineract as any,
    );
    const loan: any = {
      id: 'loan-1',
      borrowerId: 'borrower-1',
      fineractLoanId: 'core-loan-1',
      status: 'ACTIVE',
      repaymentStatus: 'OVERDUE',
      annualInterestRate: 12,
      overduePolicySnapshot: {
        ...DEFAULT_OVERDUE_CONFIGURATION,
        enabled: false,
        penaltyEnabled: false,
      },
      overdueAccrualEffectiveAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    const coreLoan: any = {
      repaymentSchedule: {
        periods: [
          {
            period: 1,
            dueDate: [2026, 1, 1],
            principalDue: 1_000_000,
            interestDue: 100_000,
            principalPaid: 0,
            interestPaid: 0,
          },
        ],
      },
    };

    const projection = await service.reconcile(
      loan,
      coreLoan,
      new Date('2026-01-03T12:00:00.000Z'),
    );

    expect(projection.overdueTier).toBeNull();
    expect(projection.repaymentStatus).toBe('OVERDUE');
    expect(fineract.createLoanCharge).not.toHaveBeenCalled();
    expect(scores.applyTierTransition).not.toHaveBeenCalled();
  });

  it('repairs a stale same-day zero checkpoint for DEMO-OVERDUE', async () => {
    const fixture = createDemoOverdueFixture();

    const projection = await fixture.service.reconcile(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );

    expect(projection.installments[0].accruedAmount).toBe(1_482);
    expect(projection.installments[0].unpostedOverdueCharges).toBe(1_482);
    expect(fixture.harness.rows[0]).toMatchObject({
      accruedAmount: 1_482,
      accruedDelta: 1_482,
      overduePrincipalInterest: 1_384,
      lateInterestOnUnpaidInterest: 98,
      collectionStatus: 'POSTED',
      fineractChargeId: 200,
    });
    expect(fixture.fineract.createLoanCharge).toHaveBeenCalledTimes(1);
  });

  it('does not double-charge a repaired checkpoint on a same-day rerun', async () => {
    const fixture = createDemoOverdueFixture();

    await fixture.service.reconcile(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );
    const retry = await fixture.service.reconcile(
      fixture.loan,
      fixture.coreLoan,
      new Date('2026-01-04T23:00:00.000Z'),
    );

    expect(retry.installments[0].accruedAmount).toBe(1_482);
    expect(retry.installments[0].unpostedOverdueCharges).toBe(0);
    expect(fixture.harness.rows[0].accruedAmount).toBe(1_482);
    expect(fixture.harness.rows[0].accruedDelta).toBe(1_482);
    expect(fixture.fineract.createLoanCharge).toHaveBeenCalledTimes(1);
  });

  it('recovers a provider-committed charge by external idempotency reference', async () => {
    const fixture = createDemoOverdueFixture();
    const originalCreate = fixture.fineract.createLoanCharge;
    fixture.fineract.createLoanCharge = jest
      .fn()
      .mockImplementation(async (...args: any[]) => {
        await originalCreate(...args);
        throw new Error('provider response lost after commit');
      });

    await fixture.service.reconcile(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );
    await fixture.service.reconcile(
      fixture.loan,
      fixture.coreLoan,
      new Date('2026-01-04T23:00:00.000Z'),
    );

    expect(fixture.fineract.createLoanCharge).toHaveBeenCalledTimes(1);
    expect(fixture.harness.rows[0]).toMatchObject({
      accruedAmount: 1_482,
      collectionStatus: 'POSTED',
      fineractChargeId: 200,
    });
  });

  it('marks the ledger NOT_READY when no Fineract overdue charge is configured', async () => {
    const fixture = createDemoOverdueFixture();
    fixture.fineract.getOverdueChargeId.mockReturnValue(null);

    const projection = await fixture.service.reconcile(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );

    expect(projection.unpostedOverdueCharges).toBe(1_482);
    expect(fixture.fineract.createLoanCharge).not.toHaveBeenCalled();
    expect(fixture.harness.rows[0]).toMatchObject({
      collectionStatus: 'NOT_READY',
      accruedAmount: 1_482,
      outstandingAmount: 1_482,
      reconciliationError: expect.stringContaining(
        'FINERACT_OVERDUE_CHARGE_ID',
      ),
    });

    const retry = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      new Date('2026-01-04T23:00:00.000Z'),
    );
    expect(retry.unpostedOverdueCharges).toBe(1_482);
  });

  it('retries a NOT_READY checkpoint after the charge ID is configured', async () => {
    const fixture = createDemoOverdueFixture();
    fixture.fineract.getOverdueChargeId
      .mockReturnValueOnce(null)
      .mockReturnValue('2');

    await fixture.service.reconcile(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );
    expect(fixture.harness.rows[0].collectionStatus).toBe('NOT_READY');

    await fixture.service.reconcile(
      fixture.loan,
      fixture.coreLoan,
      new Date('2026-01-04T23:00:00.000Z'),
    );

    expect(fixture.fineract.createLoanCharge).toHaveBeenCalledTimes(1);
    expect(fixture.harness.rows[0]).toMatchObject({
      collectionStatus: 'POSTED',
      postedAmount: 1_482,
      reconciliationError: null,
    });
  });

  it('does not mark a mismatched provider amount as posted', async () => {
    const fixture = createDemoOverdueFixture();
    fixture.fineract.createLoanCharge = jest.fn().mockResolvedValue({
      id: 201,
      externalId: 'overdue:loan-demo-overdue:core-demo-overdue:1:2026-01-04',
      amount: 1_481,
      amountOutstanding: 1_481,
      penalty: true,
    });

    await fixture.service.reconcile(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );

    expect(fixture.harness.rows[0]).toMatchObject({
      collectionStatus: 'NOT_READY',
      reconciliationError: expect.stringContaining('amount mismatch'),
    });
    expect(fixture.harness.rows[0].fineractChargeId).toBeNull();
  });

  it('marks the ledger NOT_READY when Fineract attaches the charge to another period', async () => {
    const fixture = createDemoOverdueFixture();
    (fixture.fineract as any).getLoan = jest.fn().mockResolvedValue({
      repaymentSchedule: {
        periods: [
          { period: 1, penaltyChargesDue: 0 },
          { period: 2, penaltyChargesDue: 1_482 },
        ],
      },
    });

    await fixture.service.reconcile(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );

    expect(fixture.harness.rows[0]).toMatchObject({
      collectionStatus: 'NOT_READY',
      reconciliationError: expect.stringContaining('installment mismatch'),
      fineractChargeId: null,
    });
  });

  it('continues with an explicit charge ID when the global charge list is forbidden', async () => {
    const fixture = createDemoOverdueFixture();
    fixture.fineract.listCharges.mockRejectedValue(new Error('HTTP 401'));

    await fixture.service.reconcile(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );

    expect(fixture.fineract.createLoanCharge).toHaveBeenCalledTimes(1);
    expect(fixture.harness.rows[0]).toMatchObject({
      collectionStatus: 'POSTED',
      postedAmount: 1_482,
      reconciliationError: null,
    });
  });

  it('keeps provider penalty in the reconciliation path when it is already present', async () => {
    const fixture = createDemoOverdueFixture();
    fixture.fineract.listLoanCharges.mockResolvedValue([
      {
        id: 200,
        externalId: 'overdue:loan-demo-overdue:core-demo-overdue:1:2026-01-04',
        amount: 1_482,
        amountOutstanding: 1_482,
        penalty: true,
      },
    ]);

    await fixture.service.reconcile(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );

    expect(fixture.fineract.createLoanCharge).not.toHaveBeenCalled();
    expect(fixture.harness.rows[0]).toMatchObject({
      collectionStatus: 'POSTED',
      fineractChargeId: 200,
      postedAmount: 1_482,
    });
  });

  it('keeps actual principal from Fineract separate from scheduled installment principal', async () => {
    const fixture = createDemoOverdueFixture();
    fixture.coreLoan.summary = { principalOutstanding: 10_000_000 };
    const projection = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );
    expect(projection.actualPrincipalOutstanding).toBe(10_000_000);
    expect(projection.installments[0].principalRemaining).toBe(779_754);
  });

  it('distinguishes installment overdue, loan maturity overdue and defaulted', async () => {
    const fixture = createDemoOverdueFixture();
    fixture.coreLoan.summary = { principalOutstanding: 10_000_000 };
    fixture.coreLoan.repaymentSchedule.periods.push({
      period: 2,
      dueDate: [2026, 2, 1],
      principalDue: 1_000_000,
      interestDue: 10_000,
      principalPaid: 0,
      interestPaid: 0,
    });
    const installment = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );
    expect(installment.overdueType).toBe('INSTALLMENT_OVERDUE');

    fixture.coreLoan.repaymentSchedule.periods = [
      fixture.coreLoan.repaymentSchedule.periods[0],
    ];
    const maturity = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );
    expect(maturity.overdueType).toBe('LOAN_MATURITY_OVERDUE');

    const defaultedTiers = DEFAULT_OVERDUE_CONFIGURATION.tiers.map((tier) => ({
      ...tier,
    }));
    defaultedTiers[defaultedTiers.length - 1].minOverdueDays = 2;
    fixture.loan.overduePolicySnapshot = {
      ...DEFAULT_OVERDUE_CONFIGURATION,
      tiers: defaultedTiers,
      defaultAfterDays: 91,
      penaltyStartAfterDays: 1,
    };
    fixture.coreLoan.repaymentSchedule.periods[0].dueDate = [2025, 12, 30];
    const defaulted = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );
    expect(defaulted.repaymentStatus).toBe('DEFAULTED');
    expect(defaulted.overdueType).toBe('DEFAULTED');
  });

  it('cures an installment before default when Fineract reports the principal and interest paid', async () => {
    const fixture = createDemoOverdueFixture();
    fixture.coreLoan.summary = { principalOutstanding: 0 };
    fixture.coreLoan.repaymentSchedule.periods[0].principalPaid = 779_754;
    fixture.coreLoan.repaymentSchedule.periods[0].interestPaid = 120_000;
    const projection = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );
    expect(projection.overdueDays).toBe(0);
    expect(projection.repaymentStatus).toBeNull();
    expect(projection.overdueType).toBeNull();
  });

  it('uses the DEFAULTED tier start instead of a conflicting snapshot defaultAfterDays', async () => {
    const fixture = createDemoOverdueFixture();
    const tiers = DEFAULT_OVERDUE_CONFIGURATION.tiers.map((tier) => ({
      ...tier,
    }));
    tiers[3].maxOverdueDays = 119;
    tiers[4].minOverdueDays = 120;
    fixture.loan.overduePolicySnapshot = {
      ...DEFAULT_OVERDUE_CONFIGURATION,
      tiers,
      penaltyStartAfterDays: 90,
      defaultAfterDays: 91,
    };
    fixture.coreLoan.summary = { principalOutstanding: 10_000_000 };
    const projection = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      new Date('2026-04-11T00:00:00.000Z'),
    );
    expect(projection.overdueDays).toBe(100);
    expect(projection.config.penaltyStartAfterDays).toBe(1);
    expect(projection.config.defaultAfterDays).toBe(120);
    expect(projection.repaymentStatus).toBe('CRITICAL');
    expect(projection.overdueType).toBe('LOAN_MATURITY_OVERDUE');

    const atDefaultThreshold = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      new Date('2026-05-01T00:00:00.000Z'),
    );
    expect(atDefaultThreshold.overdueDays).toBe(120);
    expect(atDefaultThreshold.repaymentStatus).toBe('DEFAULTED');
    expect(atDefaultThreshold.overdueType).toBe('DEFAULTED');
  });

  it('preserves accrued penalty and stops new penalty on the first DEFAULTED day', async () => {
    const fixture = createDemoOverdueFixture();
    const tiers = DEFAULT_OVERDUE_CONFIGURATION.tiers.map((tier) => ({
      ...tier,
    }));
    tiers[0].maxOverdueDays = 2;
    tiers[4].minOverdueDays = 3;
    fixture.loan.overduePolicySnapshot = {
      ...DEFAULT_OVERDUE_CONFIGURATION,
      tiers,
      defaultAfterDays: 91,
      penaltyStartAfterDays: 999,
      stopPenaltyAtDefault: true,
    };
    fixture.harness.rows.splice(0, fixture.harness.rows.length, {
      id: 'ledger-prior-day',
      loanId: fixture.loan.id,
      borrowerId: fixture.loan.borrowerId,
      installmentNumber: 1,
      asOfDate: new Date('2026-01-03T00:00:00.000Z'),
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-01-03T00:00:00.000Z'),
      overdueDays: 2,
      accrualDays: 2,
      calculationBase: 899_754,
      originalOverdueBase: 899_754,
      applicableRate: 0.216,
      lateInterestRate: 0.1,
      overduePrincipalInterest: 100,
      lateInterestOnUnpaidInterest: 23,
      overduePrincipalInterestExact: 100,
      lateInterestOnUnpaidInterestExact: 23,
      accruedAmount: 123,
      accruedDelta: 123,
      legalCap: 899_754,
      configuredCap: 899_754,
      capped: false,
      paidAmount: 0,
      outstandingAmount: 123,
      ruleVersion: DEFAULT_OVERDUE_CONFIGURATION.tierRuleVersion,
      legalPolicyVersion: DEFAULT_OVERDUE_CONFIGURATION.legalPolicyVersion,
      tierId: 'tier-1',
      collectionStatus: 'POSTED',
      fineractExternalId:
        'overdue:loan-demo-overdue:core-demo-overdue:1:2026-01-03',
    });

    const projection = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      new Date('2026-01-04T00:00:00.000Z'),
    );

    expect(projection.repaymentStatus).toBe('DEFAULTED');
    expect(projection.installments[0].accruedAmount).toBe(123);
    expect(projection.installments[0].unpostedOverdueCharges).toBe(0);
  });

  it('freezes the DPD90 penalty when the first observation arrives at DPD91', async () => {
    const fixture = createDemoOverdueFixture();
    fixture.loan.overduePolicySnapshot = {
      ...DEFAULT_OVERDUE_CONFIGURATION,
      gracePeriodDays: 0,
      penaltyStartAfterDays: 1,
      defaultAfterDays: 91,
      stopPenaltyAtDefault: true,
      tiers: DEFAULT_OVERDUE_CONFIGURATION.tiers.map((tier) => ({ ...tier })),
    };
    fixture.loan.overdueAccrualEffectiveAt = new Date(
      '2026-01-01T00:00:00.000Z',
    );

    const dpd90 = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      new Date('2026-04-01T00:00:00.000Z'),
    );
    const dpd91 = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      new Date('2026-04-02T00:00:00.000Z'),
    );
    const dpd92 = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      new Date('2026-04-03T00:00:00.000Z'),
    );

    expect(dpd90.overdueDays).toBe(90);
    expect(dpd90.repaymentStatus).not.toBe('DEFAULTED');
    expect(dpd90.remainingOverdueCharges).toBeGreaterThan(0);
    expect(dpd91.overdueDays).toBe(91);
    expect(dpd91.repaymentStatus).toBe('DEFAULTED');
    expect(dpd91.remainingOverdueCharges).toBe(dpd90.remainingOverdueCharges);
    expect(dpd92.overdueDays).toBe(92);
    expect(dpd92.remainingOverdueCharges).toBe(dpd90.remainingOverdueCharges);
  });

  it('allocates a loan-level penalty base across overdue installments once', async () => {
    const fixture = createDemoOverdueFixture();
    fixture.loan.overduePolicySnapshot = {
      ...DEFAULT_OVERDUE_CONFIGURATION,
      penaltyBase: 'LOAN_PRINCIPAL_OUTSTANDING',
      tiers: DEFAULT_OVERDUE_CONFIGURATION.tiers.map((tier) => ({ ...tier })),
    };
    fixture.coreLoan.summary = { principalOutstanding: 10_000_000 };
    fixture.coreLoan.repaymentSchedule.periods = [
      {
        period: 1,
        dueDate: [2026, 1, 1],
        principalDue: 5_000_000,
        interestDue: 0,
        principalPaid: 0,
        interestPaid: 0,
      },
      {
        period: 2,
        dueDate: [2026, 1, 2],
        principalDue: 5_000_000,
        interestDue: 0,
        principalPaid: 0,
        interestPaid: 0,
      },
    ];
    const projection = await fixture.service.project(
      fixture.loan,
      fixture.coreLoan,
      fixture.asOf,
    );
    expect(
      projection.installments.map((item) => item.penaltyBaseAmount),
    ).toEqual([5_000_000, 5_000_000]);
    expect(
      projection.installments.reduce(
        (sum, item) => sum + item.penaltyBaseAmount,
        0,
      ),
    ).toBe(10_000_000);
  });
});
