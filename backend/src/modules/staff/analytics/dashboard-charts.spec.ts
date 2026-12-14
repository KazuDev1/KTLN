import { createAnalyticsFixture } from '@modules/staff/analytics/analytics-test.fixture';
import { Connection } from 'mongoose';
import { AnalyticsQueryDto, resolvePeriod } from './analytics-query.dto';

type PipelineStage = Record<string, unknown> & {
  $match?: Record<string, unknown>;
};

const connection = { db: { collection: () => ({}) } } as unknown as Connection;
const query = Object.assign(new AnalyticsQueryDto(), {
  from: '2026-10-01',
  to: '2026-10-02',
  bucket: 'day',
});

describe('Dashboard chart data queries', () => {
  it('counts one completed activation per user and zero-fills the selected period', async () => {
    const service = createAnalyticsFixture(connection);
    const aggregate = jest.spyOn(service.db, 'aggregate').mockResolvedValue([
      {
        _id: {
          date: new Date('2026-09-30T17:00:00.000Z'),
          role: 'BORROWER',
        },
        count: 2,
      },
      {
        _id: {
          date: new Date('2026-09-30T17:00:00.000Z'),
          role: 'INVESTOR',
        },
        count: 1,
      },
    ]);

    await expect(service.analyticsSeries.userGrowth(query)).resolves.toEqual([
      { date: '2026-10-01', borrowers: '2', investors: '1' },
      { date: '2026-10-02', borrowers: '0', investors: '0' },
    ]);

    const [collection, pipeline] = aggregate.mock.calls[0] as unknown as [
      string,
      PipelineStage[],
    ];
    const period = resolvePeriod(query);
    expect(collection).toBe('registration_jobs');
    expect(pipeline[0]).toEqual({
      $match: {
        status: 'COMPLETED',
        updatedAt: { $gte: period.start, $lt: period.end },
      },
    });
    expect(pipeline).toEqual(
      expect.arrayContaining([
        {
          $lookup: {
            from: 'users',
            localField: 'userId',
            foreignField: 'id',
            as: 'customer',
          },
        },
        expect.objectContaining({
          $group: {
            _id: '$userId',
            role: { $first: '$__analyticsRole' },
            completedAt: { $max: '$updatedAt' },
          },
        }),
      ]),
    );
    expect(JSON.stringify(pipeline)).toContain('primaryRole');
    expect(JSON.stringify(pipeline)).toContain('BORROWER');
    expect(JSON.stringify(pipeline)).toContain('INVESTOR');
  });

  it('returns zero registration counts for an empty customer population', async () => {
    const service = createAnalyticsFixture(connection);
    jest.spyOn(service.db, 'aggregate').mockResolvedValue([]);
    await expect(service.analyticsSeries.userGrowth(query)).resolves.toEqual([
      { date: '2026-10-01', borrowers: '0', investors: '0' },
      { date: '2026-10-02', borrowers: '0', investors: '0' },
    ]);
  });

  it('uses completed repayment principal separately from total repayment and payout', async () => {
    const service = createAnalyticsFixture(connection);
    const series = jest
      .spyOn(service.analyticsSeries, 'series')
      .mockImplementation((_collection, match, _field, amount) =>
        Promise.resolve([
          {
            date: '2026-10-01',
            value:
              match.type === 'BORROWER_DISBURSEMENT'
                ? '900'
                : match.type === 'INVESTOR_RETURN'
                  ? '50'
                  : amount === 'principalAmount'
                    ? '70'
                    : '100',
          },
        ]),
      );

    await expect(service.analyticsSeries.cashflow(query)).resolves.toEqual([
      {
        date: '2026-10-01',
        disbursement: '900',
        repayment: '100',
        principalCollected: '70',
        payout: '50',
      },
    ]);
    expect(series).toHaveBeenCalledTimes(4);
    expect(
      series.mock.calls.some((call) => call[3] === 'principalAmount'),
    ).toBe(true);
    expect(series.mock.calls.every((call) => call[4] === query)).toBe(true);
    series.mockRestore();
  });

  it('counts overdue loans by the latest stored overdue-day bucket without balances or date filters', async () => {
    const service = createAnalyticsFixture(connection);
    const aggregate = jest.spyOn(service.db, 'aggregate').mockResolvedValue([
      { bucket: '1–7 ngày', count: 2, status: 'COUNT_ONLY' },
      { bucket: 'Chưa phân nhóm', count: 1, status: 'COUNT_ONLY' },
    ]);

    await expect(service.analyticsSeries.risk()).resolves.toEqual([
      { bucket: '1–7 ngày', count: 2, status: 'COUNT_ONLY' },
      { bucket: 'Chưa phân nhóm', count: 1, status: 'COUNT_ONLY' },
    ]);

    const [collection, pipeline] = aggregate.mock.calls[0] as unknown as [
      string,
      PipelineStage[],
    ];
    expect(collection).toBe('loans');
    expect(pipeline[0]?.$match).toEqual({
      status: { $in: ['ACTIVE', 'OVERDUE'] },
      $or: [{ overdueDays: { $gt: 0 } }, { status: 'OVERDUE' }],
    });
    expect(pipeline[0]?.$match).not.toHaveProperty('createdAt');
    expect(JSON.stringify(pipeline)).toContain('8–30 ngày');
    expect(JSON.stringify(pipeline)).toContain('Trên 30 ngày');
    expect(JSON.stringify(pipeline)).toContain('COUNT_ONLY');
    expect(JSON.stringify(pipeline)).toContain('"$literal":null');
    expect(JSON.stringify(pipeline)).not.toContain('outstandingPrincipal');
  });
});
