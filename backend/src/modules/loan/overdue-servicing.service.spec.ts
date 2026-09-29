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

    expect(result).toMatchObject({ revision: 1, enabled: true, penaltyEnabled: true });
    expect(policies.getOverdueConfiguration).not.toHaveBeenCalled();
    expect(policies.getOverdueConfigurationByVersion).not.toHaveBeenCalled();
  });

  it('retries projected Fineract charges after the installment has been paid', async () => {
    const externalId = 'overdue:loan-1:1:2026-01-02';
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
      listCharges: jest.fn().mockResolvedValue([
        { id: 2, penalty: true, active: true },
      ]),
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
    const externalId = 'overdue:loan-1:1:2026-01-02';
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
      find: jest.fn().mockReturnValueOnce(query([pendingCharge])).mockReturnValueOnce(query([pendingCharge])),
      exists: jest.fn(() => query(true)),
      findOneAndUpdate: jest.fn(() => query({ ...pendingCharge, collectionStatus: 'POSTING' })),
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
        periods: [{
          period: 1,
          dueDate: [2026, 1, 1],
          principalDue: 1_000_000,
          interestDue: 100_000,
          principalPaid: 1_000_000,
          interestPaid: 100_000,
        }],
      },
    };

    await service.reconcile(loan, coreLoan, new Date('2026-01-03T12:00:00.000Z'));

    expect(fineract.createLoanCharge).toHaveBeenCalledWith('core-loan-1', {
      chargeId: '2',
      amount: 10,
      dueDate: '1 January 2026',
      externalId,
    });
  });

  it('recognizes an already-confirmed Fineract penalty on retry and does not create a duplicate', async () => {
    const externalId = 'overdue:loan-1:1:2026-01-02';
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
      find: jest.fn()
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
        periods: [{
          period: 1,
          dueDate: [2026, 1, 1],
          principalDue: 1_000_000,
          interestDue: 100_000,
          principalPaid: 1_000_000,
          interestPaid: 100_000,
        }],
      },
    };

    await service.reconcile(loan, coreLoan, new Date('2026-01-03T12:00:00.000Z'));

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
      fineractExternalId: 'overdue:loan-1:1:2026-01-02',
    };
    const ledger = {
      find: jest.fn()
        .mockReturnValueOnce(query([]))
        .mockReturnValueOnce(query([pendingCharge])),
      exists: jest.fn(() => query(false)),
      findOneAndUpdate: jest.fn(() => query({
        ...pendingCharge,
        collectionStatus: 'PROJECTED',
        accruedDelta: 0,
      })),
      updateOne: jest.fn(() => query({ modifiedCount: 1 })),
    };
    const fineract = {
      listLoanCharges: jest.fn().mockResolvedValue([]),
      getOverdueChargeId: jest.fn().mockReturnValue('2'),
      listCharges: jest.fn().mockResolvedValue([{ id: 2, penalty: true, active: true }]),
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
        periods: [{
          period: 1,
          dueDate: [2026, 1, 1],
          principalDue: 1_000_000,
          interestDue: 100_000,
          principalPaid: 0,
          interestPaid: 0,
        }],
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
});
