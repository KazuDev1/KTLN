import { Model } from 'mongoose';
import { BorrowerProfile } from '@modules/borrower/schemas/borrower-profile.schema';
import { InvestorProfile } from '@modules/investor/schemas/investor-profile.schema';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { StaffDashboardService } from './staff-dashboard.service';

describe('authoritative dashboard', () => {
  function setup(trend: { _id: string; count: number }[] = []) {
    const aggregate = jest
      .fn()
      .mockResolvedValueOnce(trend)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const countDocuments = jest.fn().mockResolvedValue(0);
    const service = new StaffDashboardService(
      { countDocuments } as unknown as Model<BorrowerProfile>,
      { countDocuments } as unknown as Model<InvestorProfile>,
      { countDocuments } as unknown as Model<EkycProfile>,
      { countDocuments, aggregate } as unknown as Model<Loan>,
    );
    return { service, aggregate, countDocuments };
  }
  it('does not fabricate trend or risk counts for an empty database', async () => {
    const { service } = setup();
    const result = await service.getDashboardSummary(7);
    expect(result.loanTrend).toEqual([]);
    expect(result.aiRiskDistribution?.every((row) => row.count === 0)).toBe(
      true,
    );
    expect(result.loanStatusDistribution).toEqual([]);
    expect(result.lifecycle).toEqual({});
  });
  it.each([7, 30] as const)(
    'filters %i calendar days before aggregation and keeps a single real point',
    async (days) => {
      const { service, aggregate, countDocuments } = setup([
        { _id: '2026-10-07', count: 1 },
      ]);
      const result = await service.getDashboardSummary(days);
      const match = aggregate.mock.calls[0][0][0].$match.createdAt as {
        $gte: Date;
        $lt: Date;
      };
      expect(match.$lt.getTime() - match.$gte.getTime()).toBe(days * 86400000);
      expect(result.loanTrend).toEqual([{ date: '2026-10-07', count: 1 }]);
      expect(countDocuments).toHaveBeenCalledWith({ status: 'ACTIVE' });
      expect(countDocuments).toHaveBeenCalledWith({
        repaymentStatus: 'DEFAULTED',
        status: { $in: ['ACTIVE', 'OVERDUE'] },
      });
    },
  );
});
