import { ReducingBalanceService } from './reducing-balance.service';

describe('ReducingBalanceService', () => {
  const service = new ReducingBalanceService();

  it('reduces principal to zero and does not calculate flat-rate interest', () => {
    const schedule = service.calculate(
      12_000_000,
      12,
      12,
      new Date('2026-01-01T00:00:00.000Z'),
    );

    expect(schedule).toHaveLength(12);
    expect(schedule[0].interest).toBe(120_000);
    expect(schedule[1].interest).toBeLessThan(schedule[0].interest);
    expect(schedule[11].closingPrincipal).toBe(0);
    expect(
      schedule.reduce((total, installment) => total + installment.principal, 0),
    ).toBeCloseTo(12_000_000, 1);
  });

  it('supports zero-interest schedules without division by zero', () => {
    const schedule = service.calculate(1_200_000, 0, 12);

    expect(schedule[0]).toMatchObject({
      interest: 0,
      payment: 100_000,
      principal: 100_000,
    });
    expect(schedule[11].closingPrincipal).toBe(0);
  });
});
