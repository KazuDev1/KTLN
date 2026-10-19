import { installmentDisplayStatus } from './loan-installment-display';
describe('Read-only installment display', () => {
  const now = new Date('2026-10-10T18:00:00Z');
  const base = {
    remainingTotal: 100,
    totalPaid: 0,
    status: 'PENDING',
    dueDate: '2026-10-11',
  };
  it('uses VN date for due today', () =>
    expect(installmentDisplayStatus(base, now)).toBe('DUE'));
  it('shows paid from official remaining without recalculating money', () =>
    expect(installmentDisplayStatus({ ...base, remainingTotal: 0 }, now)).toBe(
      'PAID',
    ));
  it('shows partial payment and retains canonical overdue precedence', () => {
    expect(installmentDisplayStatus({ ...base, totalPaid: 20 }, now)).toBe(
      'PARTIALLY_PAID',
    );
    expect(
      installmentDisplayStatus(
        { ...base, totalPaid: 20, status: 'OVERDUE' },
        now,
      ),
    ).toBe('OVERDUE');
  });
  it('distinguishes upcoming, overdue and unknown dates', () => {
    expect(
      installmentDisplayStatus({ ...base, dueDate: '2026-10-12' }, now),
    ).toBe('UPCOMING');
    expect(
      installmentDisplayStatus({ ...base, dueDate: '2026-10-10' }, now),
    ).toBe('OVERDUE');
    expect(installmentDisplayStatus({ ...base, dueDate: null }, now)).toBe(
      'PENDING',
    );
  });
});
