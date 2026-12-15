import { toDecimal128 } from '@common/utils/decimal.util';
import { DEFAULT_OVERDUE_CONFIGURATION } from '@modules/system-settings/overdue-policy.types';

import { createLoanFixture } from './loan-test-fixture';
type Fixture = Awaited<ReturnType<typeof createLoanFixture>>;
describe('LoanService servicing', () => {
  let deps: Fixture['deps'];
  let service: Fixture['service'];
  let profileModel: Fixture['profileModel'];
  let fineractService: Fixture['fineractService'];
  let loanModel: Fixture['loanModel'];
  let paymentModel: Fixture['paymentModel'];
  beforeEach(async () => {
    ({ deps, service, profileModel, fineractService, loanModel, paymentModel } =
      await createLoanFixture());
  });
  describe('PHASE 12 - Active Servicing & Repayment', () => {
    let mockLoan: any;
    const loanId = 'loan-3';

    beforeEach(() => {
      mockLoan = {
        _id: loanId,
        id: loanId,
        borrowerId: 'borrower-1',
        status: 'ACTIVE',
        amount: toDecimal128(5000000),
        currency: 'VND',
        fineractLoanId: 'core-loan-1',
        outstandingPrincipal: toDecimal128(4000000),
        save: jest.fn().mockResolvedValue(true),
      };

      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockLoan),
      });

      loanModel.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      });

      fineractService.getLoan = jest.fn().mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 3300000 },
      });

      fineractService.repayLoan = jest
        .fn()
        .mockResolvedValue({ success: true });
    });

    it('normalizes the official Fineract schedule and exposes the next due installment', async () => {
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        repaymentSchedule: {
          periods: [
            {
              period: 1,
              dueDate: [2099, 1, 15],
              principalDue: 900000,
              interestDue: 100000,
              totalDueForPeriod: 1000000,
            },
            {
              period: 2,
              dueDate: [2099, 2, 15],
              principalDue: 1000000,
              interestDue: 80000,
              totalDueForPeriod: 1080000,
            },
          ],
        },
      });

      const result = await service.getOfficialRepaymentSchedule(
        loanId,
        'borrower-1',
      );

      expect(result).toMatchObject({
        repaymentType: 'INSTALLMENT',
        totalPrincipal: 1900000,
        totalInterest: 180000,
        totalRepayment: 2080000,
        remainingTotal: 2080000,
        nextInstallment: expect.objectContaining({
          installmentNumber: 1,
          remainingTotal: 1000000,
          status: 'DUE',
        }),
      });
      expect(result.installments[1].status).toBe('PENDING');
    });

    it('derives the repayment amount from the requested official installment', async () => {
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        repaymentSchedule: {
          periods: [
            {
              period: 1,
              dueDate: [2099, 1, 15],
              principalDue: 900000,
              interestDue: 100000,
              totalDueForPeriod: 1000000,
            },
          ],
        },
      });

      await expect(
        service.getRepaymentAmountForInstallment(loanId, 'borrower-1', 1),
      ).resolves.toMatchObject({ amount: 1000000 });
    });

    it('1. Payment Idempotency Test', async () => {
      paymentModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          userId: 'borrower-1',
          loanId,
          type: 'REPAYMENT',
          amount: toDecimal128(1000000),
          principalAmount: toDecimal128(900000),
          interestAmount: toDecimal128(100000),
          feeAmount: toDecimal128(0),
          penaltyAmount: toDecimal128(0),
          fineractRepaymentTransactionId: 'core-txn-1',
          repaymentMode: 'INSTALLMENT',
          externalReference: 'ABC',
          status: 'COMPLETED',
        }),
      });

      const result = await service.repayFineractLoan(
        loanId,
        'borrower-1',
        1000000,
        'ABC',
      );
      expect(result.status).toBe('COMPLETED');
      expect(fineractService.repayLoan).not.toHaveBeenCalled(); // No second payment
    });

    it('2. Post-Payment Outstanding Test', async () => {
      paymentModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await service.repayFineractLoan(loanId, 'borrower-1', 1000000, 'XYZ');

      expect(fineractService.repayLoan).toHaveBeenCalledWith(
        'core-loan-1',
        expect.objectContaining({
          transactionAmount: 1000000,
          externalId: expect.stringMatching(/^repay:[a-f0-9]{64}$/),
        }),
      );

      expect(mockLoan.amount.toString()).toBe('5000000.00'); // Assuming it was 5000000.00 Decimal128
      expect(mockLoan.outstandingPrincipal.toString()).toBe('3300000.00');
    });

    it('continues to accept repayments for defaulted loans', async () => {
      mockLoan.status = 'OVERDUE';
      mockLoan.repaymentStatus = 'DEFAULTED';
      paymentModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await service.repayFineractLoan(
        loanId,
        'borrower-1',
        1_000_000,
        'defaulted-repayment-1',
      );

      expect(fineractService.repayLoan).toHaveBeenCalledWith(
        'core-loan-1',
        expect.objectContaining({ transactionAmount: 1_000_000 }),
      );
    });

    it('3. Full Repayment Test', async () => {
      paymentModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.closed.obligations.met' },
        summary: { principalOutstanding: 0 },
      });

      await service.repayFineractLoan(loanId, 'borrower-1', 4000000, 'QWE');

      expect(mockLoan.outstandingPrincipal.toString()).toBe('0.00');
      expect(mockLoan.status).toBe('COMPLETED');
    });

    it('4. OVERDUE test', async () => {
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.overdue' },
        summary: { principalOutstanding: 4000000 },
      });

      await service.syncLoanServicing(loanId);

      expect(mockLoan.status).toBe('OVERDUE');
    });

    it('5. CURE test', async () => {
      mockLoan.status = 'OVERDUE';
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 3000000, daysInArrears: 0 },
      });

      loanModel.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([{ fineractLoanId: 'core-loan-1' }]),
      });

      await service.syncLoanServicing(loanId);

      expect(mockLoan.status).toBe('ACTIVE');
      expect(profileModel.updateOne).toHaveBeenCalledWith(
        { userId: 'borrower-1' },
        { $set: { debtGroup: 1, debtGroupVerificationPending: false } },
      );
    });

    it('blocks payoff while an overdue penalty is still NOT_READY', async () => {
      jest.spyOn(deps.servicing, 'syncLoanServicing').mockResolvedValue(null);
      Object.assign(deps.payoff, {
        overdueServicing: {
          project: jest
            .fn()
            .mockResolvedValue({ unpostedOverdueCharges: 1_482 }),
        },
      });
      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...mockLoan,
          status: 'OVERDUE',
          fineractLoanId: 'core-loan-1',
        }),
      });
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        repaymentSchedule: { periods: [] },
      });
      fineractService.getLoanForeclosureTemplate = jest.fn();

      await expect(
        service.getPayoffQuote(loanId, 'borrower-1'),
      ).rejects.toMatchObject({
        code: 'PAYOFF_NOT_AVAILABLE',
        response: expect.objectContaining({
          message: expect.stringContaining('NOT READY'),
        }),
      });
      expect(fineractService.getLoanForeclosureTemplate).not.toHaveBeenCalled();
    });

    it('uses the provider penalty portion in the payoff quote after reconciliation', async () => {
      jest.spyOn(deps.servicing, 'syncLoanServicing').mockResolvedValue(null);
      Object.assign(deps.payoff, {
        overdueServicing: {
          project: jest
            .fn()
            .mockResolvedValue({ unpostedOverdueCharges: 0, installments: [] }),
        },
      });
      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...mockLoan,
          status: 'OVERDUE',
          fineractLoanId: 'core-loan-1',
          currency: 'VND',
        }),
      });
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 1_000_000 },
        repaymentSchedule: {
          periods: [
            {
              period: 1,
              dueDate: [2026, 1, 1],
              principalDue: 1_000_000,
              interestDue: 0,
              feeChargesDue: 0,
              penaltyChargesDue: 1_482,
              principalPaid: 0,
              interestPaid: 0,
              feeChargesPaid: 0,
              penaltyChargesPaid: 0,
              totalDueForPeriod: 1_001_482,
            },
          ],
        },
      });
      fineractService.getLoanForeclosureTemplate = jest.fn();
      fineractService.getLoanForeclosureTemplate.mockResolvedValue({
        amount: 1_001_482,
        principalPortion: 1_000_000,
        interestPortion: 0,
        feeChargesPortion: 0,
        penaltyChargesPortion: 1_482,
      });

      const quote = await service.getPayoffQuote(loanId, 'borrower-1');

      expect(quote.lateFees).toBe(1_482);
      expect(quote.unclassifiedOverdueCharges).toBe(1_482);
      expect(quote.overduePrincipalInterest).toBeNull();
      expect(quote.lateInterestOnUnpaidInterest).toBeNull();
      expect(quote.violationPenalty).toBeNull();
      expect(quote.totalPayoffAmount).toBe(1_001_482);
      expect(fineractService.getLoanForeclosureTemplate).toHaveBeenCalledWith(
        'core-loan-1',
        expect.objectContaining({ transactionDate: expect.any(String) }),
      );
    });

    it('uses the effective payoff date as the interest split cutoff', async () => {
      jest.spyOn(deps.servicing, 'syncLoanServicing').mockResolvedValue(null);
      Object.assign(deps.payoff, {
        overdueServicing: {
          project: jest
            .fn()
            .mockResolvedValue({ unpostedOverdueCharges: 0, installments: [] }),
        },
      });
      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...mockLoan,
          status: 'OVERDUE',
          fineractLoanId: 'core-loan-1',
          currency: 'VND',
        }),
      });
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 1_000_000 },
        repaymentSchedule: {
          periods: [
            {
              period: 1,
              dueDate: [2026, 1, 15],
              principalDue: 1_000_000,
              interestDue: 120_000,
              feeChargesDue: 0,
              penaltyChargesDue: 0,
              principalPaid: 0,
              interestPaid: 0,
              feeChargesPaid: 0,
              penaltyChargesPaid: 0,
              totalDueForPeriod: 1_120_000,
            },
          ],
        },
      });
      fineractService.getLoanForeclosureTemplate = jest.fn().mockResolvedValue({
        amount: 1_015_000,
        principalPortion: 1_000_000,
        interestPortion: 15_000,
        feeChargesPortion: 0,
        penaltyChargesPortion: 0,
      });

      const quote = await service.getPayoffQuote(
        loanId,
        'borrower-1',
        '1 January 2026',
      );

      expect(quote.overdueInterest).toBe(0);
      expect(quote.accruedInterest).toBe(15_000);
      expect(fineractService.getLoanForeclosureTemplate).toHaveBeenCalledWith(
        'core-loan-1',
        { transactionDate: '1 January 2026' },
      );
    });

    it('rejects normal early settlement after a default snapshot is frozen', async () => {
      jest.spyOn(deps.servicing, 'syncLoanServicing').mockResolvedValue(null);
      Object.assign(deps.payoff, {
        overdueServicing: {
          project: jest.fn().mockResolvedValue({
            unpostedOverdueCharges: 0,
            overdueType: 'DEFAULTED',
            installments: [],
          }),
        },
      });
      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...mockLoan,
          status: 'OVERDUE',
          repaymentStatus: 'DEFAULTED',
          defaultedAt: new Date('2026-05-01T00:00:00.000Z'),
          fineractLoanId: 'core-loan-1',
          currency: 'VND',
        }),
      });
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 1_000_000 },
        repaymentSchedule: { periods: [] },
      });
      fineractService.getLoanForeclosureTemplate = jest.fn().mockResolvedValue({
        amount: 1_001_482,
        principalPortion: 1_000_000,
        interestPortion: 0,
        feeChargesPortion: 0,
        penaltyChargesPortion: 1_482,
      });

      await expect(
        service.getPayoffQuote(loanId, 'borrower-1'),
      ).rejects.toMatchObject({
        code: 'EARLY_SETTLEMENT_NOT_ALLOWED_FOR_DEFAULTED_LOAN',
      });
      expect(fineractService.getLoanForeclosureTemplate).not.toHaveBeenCalled();
    });

    it('captures default debt once from the provider schedule during servicing sync', async () => {
      mockLoan.status = 'ACTIVE';
      mockLoan.overduePolicySnapshot = DEFAULT_OVERDUE_CONFIGURATION;
      mockLoan.overdueAccrualEffectiveAt = new Date('2026-01-01T00:00:00.000Z');
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        status: { code: 'loanStatusType.overdue' },
        summary: { principalOutstanding: 10_000_000 },
        repaymentSchedule: {
          periods: [
            {
              period: 1,
              dueDate: [2025, 12, 1],
              principalDue: 10_000_000,
              interestDue: 120_000,
              principalPaid: 0,
              interestPaid: 0,
              feeChargesDue: 5_000,
              feeChargesPaid: 1_000,
              penaltyChargesDue: 1_482,
              penaltyChargesPaid: 0,
            },
          ],
        },
      });
      Object.assign(deps.servicing, {
        overdueServicing: {
          configurationForLoan: jest
            .fn()
            .mockResolvedValue(DEFAULT_OVERDUE_CONFIGURATION),
          reconcile: jest.fn().mockResolvedValue({
            repaymentStatus: 'DEFAULTED',
            overdueType: 'DEFAULTED',
            overdueDays: 302,
            overdueTier: { id: 'tier-5' },
            config: DEFAULT_OVERDUE_CONFIGURATION,
            remainingOverdueCharges: 1_482,
            installments: [{ lateInterestOnUnpaidInterest: 98 }],
          }),
        },
      });

      await service.syncLoanServicing(loanId);

      expect(mockLoan.defaultedAt).toBeInstanceOf(Date);
      expect(mockLoan.defaultDebtSnapshot).toMatchObject({
        principalOutstanding: 10_000_000,
        normalInterestOutstanding: 120_000,
        penaltyOutstanding: 1_384,
        unpaidFees: 4_000,
      });
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ id: loanId }),
        expect.objectContaining({
          $set: expect.objectContaining({
            defaultDebtSnapshot: expect.any(Object),
          }),
        }),
        expect.any(Object),
      );
    });

    describe('debt verification after a servicing run', () => {
      let loans: any[];
      let profile: { debtGroup: number; debtGroupVerificationPending: boolean };
      const core = (days: number) => ({
        summary: { principalOutstanding: 1000, daysInArrears: days },
      });

      beforeEach(() => {
        profile = { debtGroup: 4, debtGroupVerificationPending: false };
        loans = [
          mockLoan,
          { ...mockLoan, id: 'loan-4', fineractLoanId: 'core-loan-2' },
        ];
        loanModel.find.mockImplementation((filter: any) => ({
          select() {
            return this;
          },
          lean() {
            return this;
          },
          sort() {
            return this;
          },
          cursor: () => loans,
          exec: async () =>
            loans.filter(
              (loan) =>
                loan.borrowerId === filter.borrowerId &&
                filter.status.$in.includes(loan.status),
            ),
        }));
        loanModel.findOne.mockImplementation(({ id }: { id: string }) => ({
          exec: async () => loans.find((loan) => loan.id === id),
        }));
        profileModel.find.mockImplementation(
          ({ debtGroupVerificationPending }: any) => ({
            select() {
              return this;
            },
            lean() {
              return this;
            },
            cursor: () =>
              profile.debtGroupVerificationPending ===
              debtGroupVerificationPending
                ? [{ userId: mockLoan.borrowerId }]
                : [],
          }),
        );
        profileModel.updateOne.mockImplementation(
          (_filter: any, { $set }: any) => ({
            exec: async () => {
              Object.assign(profile, $set);
              return { matchedCount: 1 };
            },
          }),
        );
      });

      it('preserves the last group after a partial failure and clears pending on a complete retry', async () => {
        fineractService.getLoan
          .mockResolvedValueOnce(core(0))
          .mockRejectedValueOnce(new Error('timeout'));
        await expect(service.syncOpenLoanServicing()).resolves.toEqual({
          scanned: 2,
          synced: 1,
          skipped: 0,
          failed: 1,
          borrowers: 1,
          debtGroupFailures: 1,
        });
        expect(profile).toEqual({
          debtGroup: 4,
          debtGroupVerificationPending: true,
        });
        expect(fineractService.getLoan).toHaveBeenCalledTimes(2);
        fineractService.getLoan
          .mockResolvedValueOnce(core(50))
          .mockResolvedValueOnce(core(0));
        await expect(service.syncOpenLoanServicing()).resolves.toEqual({
          scanned: 2,
          synced: 2,
          skipped: 0,
          failed: 0,
          borrowers: 1,
          debtGroupFailures: 0,
        });
        expect(profile).toEqual({
          debtGroup: 2,
          debtGroupVerificationPending: false,
        });
        expect(fineractService.getLoan).toHaveBeenCalledTimes(4);
      });

      it('counts both provider failures once per loan and once for the borrower', async () => {
        fineractService.getLoan.mockRejectedValue(new Error('timeout'));
        await expect(service.syncOpenLoanServicing()).resolves.toEqual({
          scanned: 2,
          synced: 0,
          skipped: 0,
          failed: 2,
          borrowers: 1,
          debtGroupFailures: 1,
        });
        expect(profile).toEqual({
          debtGroup: 4,
          debtGroupVerificationPending: true,
        });
        expect(fineractService.getLoan).toHaveBeenCalledTimes(2);
      });

      it('includes open loans with missing Fineract identifiers in the scan', async () => {
        loans = [{ ...mockLoan, fineractLoanId: null }];
        await expect(service.syncOpenLoanServicing()).resolves.toMatchObject({
          scanned: 1,
          failed: 1,
          skipped: 0,
          debtGroupFailures: 1,
        });
        expect(loanModel.find.mock.calls[0][0]).not.toHaveProperty(
          'fineractLoanId',
        );
        expect(fineractService.getLoan).not.toHaveBeenCalled();
        expect(profile).toEqual({
          debtGroup: 4,
          debtGroupVerificationPending: true,
        });
      });

      it('resets to group 1 only after confirming there are no open loans left', async () => {
        loans = [];
        profile.debtGroupVerificationPending = true;
        await expect(service.syncOpenLoanServicing()).resolves.toEqual({
          scanned: 0,
          synced: 0,
          skipped: 0,
          failed: 0,
          borrowers: 1,
          debtGroupFailures: 0,
        });
        expect(profile).toEqual({
          debtGroup: 1,
          debtGroupVerificationPending: false,
        });
        expect(fineractService.getLoan).not.toHaveBeenCalled();
      });

      it('skips a record that has left the queue since the scan', async () => {
        loans = [mockLoan];
        loanModel.findOne.mockReturnValueOnce({ exec: async () => null });
        await expect(service.syncOpenLoanServicing()).resolves.toEqual({
          scanned: 1,
          synced: 0,
          skipped: 1,
          failed: 0,
          borrowers: 0,
          debtGroupFailures: 0,
        });
        expect(fineractService.getLoan).not.toHaveBeenCalled();
      });

      it('separates a synchronized balance from missing arrears data', async () => {
        loans = [mockLoan];
        await expect(service.syncOpenLoanServicing()).resolves.toMatchObject({
          scanned: 1,
          synced: 1,
          failed: 0,
          debtGroupFailures: 1,
        });
        expect(profile).toEqual({
          debtGroup: 4,
          debtGroupVerificationPending: true,
        });
      });

      it('marks an individual sync failure even when debt recalculation is deferred', async () => {
        fineractService.getLoan.mockRejectedValue(new Error('timeout'));
        await expect(
          service.syncLoanServicing(loanId, { recalculateDebt: false }),
        ).resolves.toBeNull();
        expect(profile).toEqual({
          debtGroup: 4,
          debtGroupVerificationPending: true,
        });
      });

      it.each([
        { summary: { daysInArrears: -1 } },
        { summary: { daysInArrears: NaN } },
        { repaymentSchedule: { periods: [] } },
        { repaymentSchedule: { periods: [{ disbursement: true }] } },
        {
          repaymentSchedule: {
            periods: [{ totalOutstandingForPeriod: 0 }, {}],
          },
        },
        {
          repaymentSchedule: {
            periods: [{ totalOutstandingForPeriod: 1, dueDate: [2026, 2, 30] }],
          },
        },
      ])(
        'does not turn incomplete arrears data into a clean group %#',
        async (response) => {
          fineractService.getLoan.mockResolvedValue(response);
          await expect(
            service.recalculateBorrowerDebtGroup(mockLoan.borrowerId),
          ).resolves.toBe(false);
          expect(profile).toEqual({
            debtGroup: 4,
            debtGroupVerificationPending: true,
          });
        },
      );

      it('counts a missing provider summary as a failed sync', async () => {
        loans = [mockLoan];
        fineractService.getLoan.mockResolvedValue({ summary: {} });
        await expect(service.syncOpenLoanServicing()).resolves.toMatchObject({
          scanned: 1,
          failed: 1,
          synced: 0,
          skipped: 0,
          debtGroupFailures: 1,
        });
        expect(profile).toEqual({
          debtGroup: 4,
          debtGroupVerificationPending: true,
        });
      });
    });

    it('6. MULTIPLE LOAN MAX DEBT GROUP', async () => {
      loanModel.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest
          .fn()
          .mockResolvedValue([
            { fineractLoanId: 'loan-A' },
            { fineractLoanId: 'loan-B' },
            { fineractLoanId: 'loan-C' },
          ]),
      });

      fineractService.getLoan.mockImplementation(async (fineractId: string) => {
        if (fineractId === 'loan-A') return { summary: { daysInArrears: 0 } }; // Group 1
        if (fineractId === 'loan-B') return { summary: { daysInArrears: 150 } }; // Group 3
        if (fineractId === 'loan-C') return { summary: { daysInArrears: 50 } }; // Group 2
        return null;
      });

      await service.recalculateBorrowerDebtGroup('borrower-1');

      expect(profileModel.updateOne).toHaveBeenCalledWith(
        { userId: 'borrower-1' },
        { $set: { debtGroup: 3, debtGroupVerificationPending: false } },
      );
    });

    it('7. DPD derived from repayment schedule when daysInArrears missing', async () => {
      loanModel.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([{ fineractLoanId: 'loan-D' }]),
      });

      const today = new Date();
      const pastDate = new Date(today);
      pastDate.setDate(today.getDate() - 15); // 15 days overdue -> Group 2 (10-90)

      fineractService.getLoan.mockResolvedValue({
        repaymentSchedule: {
          periods: [
            {
              dueDate: [
                pastDate.getFullYear(),
                pastDate.getMonth() + 1,
                pastDate.getDate(),
              ],
              totalOutstandingForPeriod: 1000,
            },
          ],
        },
      });

      await service.recalculateBorrowerDebtGroup('borrower-1');

      expect(profileModel.updateOne).toHaveBeenCalledWith(
        { userId: 'borrower-1' },
        { $set: { debtGroup: 2, debtGroupVerificationPending: false } },
      );
    });
  });
});
