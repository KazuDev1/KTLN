import {
  LOAN_DUE_SERVICING_STATUSES,
  LOAN_SERVICING_STATUSES,
  UPCOMING_DUE_WINDOW_DAYS,
  servicingSnapshotFreshnessCutoff,
  upcomingDueWindow,
} from '@modules/loan/loan-servicing-snapshot';
import { BadRequestException, Injectable } from '@nestjs/common';
import {
  type Doc,
  EVENT_KEY,
  PAYOUT_KEY,
  REPAYMENT_KEY,
  decimal,
  financialPipeline,
  text,
} from './analytics-aggregation';
import {
  AnalyticsQueryDto,
  TIMEZONE,
  resolvePeriod,
} from './analytics-query.dto';
import { REVIEW } from './analytics-queue';
import { AnalyticsRepository } from './analytics.repository';
@Injectable()
export class AnalyticsSeriesService {
  constructor(private readonly db: AnalyticsRepository) {}

  private dateBuckets(period: ReturnType<typeof resolvePeriod>) {
    const buckets = new Map<string, string>();
    for (
      let date = new Date(period.start);
      date < period.end;
      date = new Date(date.getTime() + 86_400_000)
    ) {
      const local = new Date(date.getTime() + 7 * 3_600_000);
      if (period.bucket === 'week')
        local.setUTCDate(local.getUTCDate() - ((local.getUTCDay() + 6) % 7));
      if (period.bucket === 'month') local.setUTCDate(1);
      const label = local.toISOString().slice(0, 10);
      buckets.set(new Date(`${label}T00:00:00+07:00`).toISOString(), label);
    }
    return [...buckets].map(([key, date]) => ({ key, date }));
  }

  async series(
    collection: string,
    match: Doc,
    field: string,
    amount: string | null,
    query: AnalyticsQueryDto,
  ) {
    const period = resolvePeriod(query);
    const unit = period.bucket;
    const dedup: Doc | string =
      collection === 'platform_fee_transactions'
        ? '$loanId'
        : collection === 'payments' && match.type === 'REPAYMENT'
          ? REPAYMENT_KEY
          : collection === 'payments' && match.type === 'INVESTOR_RETURN'
            ? PAYOUT_KEY
            : EVENT_KEY;
    const rows = await this.db.aggregate(collection, [
      ...(amount
        ? financialPipeline(
            { ...match, [field]: { $gte: period.start, $lt: period.end } },
            dedup,
            [amount],
          )
        : [
            {
              $match: {
                ...match,
                [field]: { $gte: period.start, $lt: period.end },
              },
            },
          ]),
      {
        $group: {
          _id: {
            $dateTrunc: {
              date: `$${field}`,
              unit,
              timezone: TIMEZONE,
              startOfWeek: 'monday',
            },
          },
          value: { $sum: amount ? decimal(amount) : 1 },
          invalidAmounts: {
            $sum: amount
              ? {
                  $cond: [
                    {
                      $or: [
                        { $eq: [decimal(amount), null] },
                        '$__analyticsConflict',
                      ],
                    },
                    1,
                    0,
                  ],
                }
              : 0,
          },
        },
      },
      { $sort: { _id: 1 } },
    ]);
    if (rows.some((row) => row.invalidAmounts > 0))
      throw new BadRequestException(
        'Financial series unavailable: missing, invalid or conflicting confirmed amount',
      );
    const values = new Map(
      rows.map((row) => [
        new Date(row._id as Date).toISOString(),
        text(row.value) ?? '0',
      ]),
    );
    return this.dateBuckets(period).map(({ key, date }) => ({
      date,
      value: values.get(key) ?? '0',
    }));
  }

  /** Successful registrations use the completion timestamp of their provisioning job. */
  async userGrowth(query: AnalyticsQueryDto) {
    const period = resolvePeriod(query);
    const roles = { $ifNull: ['$customer.roles', []] };
    const rows = await this.db.aggregate<{
      _id: { date: Date; role: string };
      count: number;
    }>('registration_jobs', [
      {
        $match: {
          status: 'COMPLETED',
          updatedAt: { $gte: period.start, $lt: period.end },
        },
      },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: 'id',
          as: 'customer',
        },
      },
      { $unwind: '$customer' },
      {
        $set: {
          __analyticsRole: {
            $switch: {
              branches: [
                {
                  case: {
                    $in: ['$customer.primaryRole', ['BORROWER', 'INVESTOR']],
                  },
                  then: '$customer.primaryRole',
                },
                {
                  case: {
                    $and: [
                      { $in: ['BORROWER', roles] },
                      { $not: [{ $in: ['INVESTOR', roles] }] },
                    ],
                  },
                  then: 'BORROWER',
                },
                {
                  case: {
                    $and: [
                      { $in: ['INVESTOR', roles] },
                      { $not: [{ $in: ['BORROWER', roles] }] },
                    ],
                  },
                  then: 'INVESTOR',
                },
              ],
              default: null,
            },
          },
        },
      },
      { $match: { __analyticsRole: { $in: ['BORROWER', 'INVESTOR'] } } },
      {
        $group: {
          _id: '$userId',
          role: { $first: '$__analyticsRole' },
          completedAt: { $max: '$updatedAt' },
        },
      },
      {
        $group: {
          _id: {
            date: {
              $dateTrunc: {
                date: '$completedAt',
                unit: period.bucket,
                timezone: TIMEZONE,
                startOfWeek: 'monday',
              },
            },
            role: '$role',
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.date': 1, '_id.role': 1 } },
    ]);
    const values = new Map<string, { borrowers: string; investors: string }>();
    for (const row of rows) {
      const key = new Date(row._id.date).toISOString();
      const current = values.get(key) ?? { borrowers: '0', investors: '0' };
      if (row._id.role === 'BORROWER')
        current.borrowers = text(row.count) ?? '0';
      if (row._id.role === 'INVESTOR')
        current.investors = text(row.count) ?? '0';
      values.set(key, current);
    }
    return this.dateBuckets(period).map(({ key, date }) => ({
      date,
      borrowers: values.get(key)?.borrowers ?? '0',
      investors: values.get(key)?.investors ?? '0',
    }));
  }

  async cashflow(query: AnalyticsQueryDto) {
    const [disbursement, repayment, principalCollected, payout] =
      await Promise.all([
        this.series(
          'financial_movements',
          {
            type: 'BORROWER_DISBURSEMENT',
            status: 'COMPLETED',
            currency: 'VND',
          },
          'completedAt',
          'amount',
          query,
        ),
        this.series(
          'payments',
          {
            type: 'REPAYMENT',
            status: 'COMPLETED',
            repaymentRefunded: { $ne: true },
          },
          'completedAt',
          'amount',
          query,
        ),
        this.series(
          'payments',
          {
            type: 'REPAYMENT',
            status: 'COMPLETED',
            repaymentRefunded: { $ne: true },
          },
          'completedAt',
          'principalAmount',
          query,
        ),
        this.series(
          'payments',
          { type: 'INVESTOR_RETURN', status: 'COMPLETED' },
          'completedAt',
          'amount',
          query,
        ),
      ]);
    return disbursement.map((item, index) => ({
      date: item.date,
      disbursement: item.value,
      repayment: repayment[index].value,
      principalCollected: principalCollected[index].value,
      payout: payout[index].value,
    }));
  }

  async risk() {
    return this.db.aggregate('loans', [
      {
        $match: {
          status: { $in: ['ACTIVE', 'OVERDUE'] },
          $or: [{ overdueDays: { $gt: 0 } }, { status: 'OVERDUE' }],
        },
      },
      {
        $group: {
          _id: {
            $switch: {
              branches: [
                {
                  case: {
                    $and: [
                      { $gt: [{ $ifNull: ['$overdueDays', 0] }, 0] },
                      { $lte: ['$overdueDays', 7] },
                    ],
                  },
                  then: '1–7 ngày',
                },
                {
                  case: {
                    $and: [
                      { $gt: ['$overdueDays', 7] },
                      { $lte: ['$overdueDays', 30] },
                    ],
                  },
                  then: '8–30 ngày',
                },
                { case: { $gt: ['$overdueDays', 30] }, then: 'Trên 30 ngày' },
              ],
              default: 'Chưa phân nhóm',
            },
          },
          count: { $sum: 1 },
          defaulted: {
            $sum: { $cond: [{ $eq: ['$repaymentStatus', 'DEFAULTED'] }, 1, 0] },
          },
        },
      },
      {
        $project: {
          _id: 0,
          bucket: '$_id',
          count: 1,
          defaulted: 1,
          storedPrincipal: { $literal: null },
          status: { $literal: 'COUNT_ONLY' },
          penaltyOutstanding: { $literal: null },
        },
      },
    ]);
  }

  async loanWatch(now: Date) {
    const freshAfter = servicingSnapshotFreshnessCutoff(now);
    const dueWindow = upcomingDueWindow(now);
    const [rawResult] = await this.db.aggregate('loans', [
      {
        $match: {
          $or: [{ status: { $in: [...LOAN_SERVICING_STATUSES] } }, REVIEW],
        },
      },
      {
        $facet: {
          dueSoon: [
            {
              $match: {
                status: { $in: [...LOAN_DUE_SERVICING_STATUSES] },
                servicingScheduleAvailable: true,
                servicingScheduleSyncedAt: { $gte: freshAfter },
                nextInstallmentDueAt: {
                  $gte: dueWindow.start,
                  $lt: dueWindow.endExclusive,
                },
                $or: [{ overdueDays: { $lte: 0 } }, { overdueDays: null }],
              },
            },
            { $count: 'count' },
          ],
          overdue: [
            {
              $match: {
                status: { $in: [...LOAN_SERVICING_STATUSES] },
                servicingScheduleAvailable: true,
                servicingScheduleSyncedAt: { $gte: freshAfter },
                $or: [{ overdueDays: { $gt: 0 } }, { status: 'OVERDUE' }],
              },
            },
            { $count: 'count' },
          ],
          needsReview: [{ $match: REVIEW }, { $count: 'count' }],
          servicingCoverage: [
            { $match: { status: { $in: [...LOAN_SERVICING_STATUSES] } } },
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                fresh: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$servicingScheduleAvailable', true] },
                          { $gte: ['$servicingScheduleSyncedAt', freshAfter] },
                          { $eq: [{ $type: '$fineractLoanId' }, 'string'] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                asOf: { $max: '$servicingScheduleSyncedAt' },
              },
            },
          ],
        },
      },
    ]);

    const result = rawResult as
      | {
          dueSoon?: { count?: number }[];
          overdue?: { count?: number }[];
          needsReview?: { count?: number }[];
          servicingCoverage?: {
            total?: number;
            fresh?: number;
            asOf?: Date | string | null;
          }[];
        }
      | undefined;
    const count = (rows?: { count?: number }[]) =>
      Number(rows?.[0]?.count ?? 0);
    const coverage = result?.servicingCoverage?.[0];
    const servicingLoanCount = Number(coverage?.total ?? 0);
    const freshServicingLoanCount = Number(coverage?.fresh ?? 0);
    const servicingAvailable = servicingLoanCount === freshServicingLoanCount;
    const servicingAsOf = coverage?.asOf
      ? new Date(coverage.asOf).toISOString()
      : null;

    return [
      {
        dueSoonCount: servicingAvailable ? count(result?.dueSoon) : null,
        overdueCount: servicingAvailable ? count(result?.overdue) : null,
        needsReviewCount: count(result?.needsReview),
        servicingAvailable,
        servicingLoanCount,
        freshServicingLoanCount,
        servicingAsOf,
        dueSoonWindowDays: UPCOMING_DUE_WINDOW_DAYS,
      },
    ];
  }
}
