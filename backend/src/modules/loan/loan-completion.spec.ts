import { deriveLoanCompletionType as derive } from './loan-completion';

const period = (period: number, month: number, paid = true, day = 4) => ({
  period,
  dueDate: [2026, month, 4],
  obligationsMetOnDate: [2026, month, day],
  principalDue: 100,
  interestDue: 10,
  principalPaid: paid ? 100 : 40,
  interestPaid: paid ? 10 : 0,
  totalDueForPeriod: 110,
});
const tx = (id: number, month: number, day = 4) => ({
  id,
  date: [2026, month, day],
  type: { repayment: true },
});
describe('loan completion payment evidence', () => {
  it('recognizes twelve separate on-time repayments', () => {
    const core = {
      repaymentSchedule: {
        periods: Array.from({ length: 12 }, (_, i) => period(i + 1, i + 1)),
      },
      transactions: Array.from({ length: 12 }, (_, i) => tx(i + 1, i + 1)),
    };
    const result = derive(core);
    expect(result.completion.type).toBe('SCHEDULE_COMPLETED');
    expect(result.completion.paidInstallments).toBe(12);
    expect(result.repaymentHistory.every((p: any) => p.daysLate === 0)).toBe(
      true,
    );
  });
  it('preserves late and partial rows, including defaulted loans', () => {
    const r = derive({
      status: 'DEFAULTED',
      repaymentSchedule: {
        periods: [period(3, 3, true, 14), period(4, 4, false)],
      },
      transactions: [tx(1, 3, 14)],
    });
    expect(r.repaymentHistory[0].daysLate).toBe(10);
    expect(r.repaymentHistory[1].status).toBe('PARTIAL');
    expect(r.repaymentHistory[1].principalPaid).toBeLessThan(
      r.repaymentHistory[1].principalDue,
    );
  });
  it('does not fabricate dates from closed status or reversed transactions', () => {
    const r = derive({
      status: 'CLOSED',
      repaymentSchedule: { periods: [period(1, 1)] },
      transactions: [{ ...tx(1, 1), manuallyReversed: true }],
    });
    expect(r.completion.type).toBe('UNKNOWN');
    expect(r.repaymentHistory[0].actualPaidAt).toBeNull();
  });
  it('distinguishes maturity lump sum from monthly repayments', () => {
    const r = derive({
      repaymentSchedule: {
        periods: [
          period(1, 1, true, 4),
          { ...period(2, 2), obligationsMetOnDate: [2026, 1, 4] },
        ],
      },
      transactions: [tx(1, 1)],
    });
    expect(r.completion.type).toBe('UNKNOWN');
    const maturity = derive({
      repaymentSchedule: {
        periods: [
          { ...period(1, 1), obligationsMetOnDate: [2026, 2, 4] },
          period(2, 2),
        ],
      },
      transactions: [tx(1, 2)],
    });
    expect(maturity.completion.type).toBe('MATURITY_FULL_PAYMENT');
  });
  it('requires a matched payoff transaction for early settlement', () => {
    const core = {
      repaymentSchedule: { periods: [period(1, 12, false)] },
      transactions: [tx(9, 3)],
    };
    const payments = [
      {
        type: 'REPAYMENT',
        status: 'COMPLETED',
        repaymentMode: 'FULL_PAYOFF',
        fineractRepaymentTransactionId: '9',
        payoffSnapshot: { outstandingPrincipal: 100 },
      },
    ];
    expect(derive(core, payments).completion.type).toBe('EARLY_SETTLEMENT');
    expect(
      derive(core, [{ ...payments[0], fineractRepaymentTransactionId: '99' }])
        .completion.type,
    ).toBe('UNKNOWN');
  });
  it('recognizes scheduled repayment followed by arrears cure without guessing early payoff', () => {
    const result = derive({
      repaymentSchedule: {
        periods: [
          period(1, 1),
          period(2, 2),
          { ...period(3, 3), obligationsMetOnDate: [2026, 2, 4] },
        ],
      },
      transactions: [tx(1, 1), tx(2, 2)],
    });
    expect(result.completion.type).toBe('SCHEDULE_COMPLETED');
    expect(
      derive({
        repaymentSchedule: {
          periods: [{ ...period(1, 3), obligationsMetOnDate: [2026, 2, 4] }],
        },
        transactions: [tx(1, 2)],
      }).completion.type,
    ).toBe('UNKNOWN');
  });
  it('does not erase historical collected charges with a cured zero projection', () => {
    const result = derive(
      {
        repaymentSchedule: {
          periods: [
            {
              ...period(1, 1),
              penaltyChargesDue: 5,
              penaltyChargesPaid: 5,
              totalDueForPeriod: 115,
            },
          ],
        },
        transactions: [tx(1, 1)],
      },
      [],
      [
        {
          installmentNumber: 1,
          overduePrincipalInterest: 0,
          lateInterestOnUnpaidInterest: 0,
        },
      ],
    );
    expect(result.repaymentHistory[0].totalPaid).toBe(115);
    expect(result.repaymentHistory[0].overduePrincipalInterest).toBeNull();
    expect(result.repaymentHistory[0].lateInterestOnUnpaidInterest).toBeNull();
  });
});
