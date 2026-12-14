import { Injectable } from '@nestjs/common';
import {
  type Doc,
  EVENT_KEY,
  PAYOUT_KEY,
  REPAYMENT_KEY,
  decimal,
  text,
} from './analytics-aggregation';
import { AnalyticsBalancesService } from './analytics-balances.service';
import { AnalyticsOperationsService } from './analytics-operations.service';
import {
  AnalyticsQueryDto,
  TIMEZONE,
  resolvePeriod,
} from './analytics-query.dto';
import { AnalyticsSeriesService } from './analytics-series.service';
import { AnalyticsRepository } from './analytics.repository';
import type { Metric } from './analytics.types';
@Injectable()
export class AnalyticsOverviewService {
  constructor(
    private readonly db: AnalyticsRepository,
    private readonly analyticsBalances: AnalyticsBalancesService,
    private readonly analyticsOperations: AnalyticsOperationsService,
    private readonly analyticsSeries: AnalyticsSeriesService,
  ) {}

  async overview(query: AnalyticsQueryDto) {
    const now = new Date();
    const period = resolvePeriod(query, now);
    const during = { $gte: period.start, $lt: period.end };
    const warnings: string[] = [
      'Confirmed local ledger statuses; provider-side reversals not reconciled into these records cannot be detected by analytics.',
      'Balances and operational queues are current snapshots, independent of the selected transaction period.',
      'Early-settlement fees/compensation are separate from contractual interest and platform fees; payout recipients follow persisted allocations. Legacy fee and payment records lack currency; their existing settlement convention is VND.',
      'Gross disbursement unavailable: POSTED fee ledger is not an authoritative disbursement transaction source and may omit partial settlement. No authoritative disbursement event read model is persisted.',
      'Conflicting successful amounts for a canonical event make monetary metrics/reports unavailable. Persisted REVERSED/REFUNDED evidence invalidates completed retries before period filtering.',
      'Platform-fee card covers origination POSTED ledger only; investor-request fees/refunds are distinct movement types and are not silently netted into this card. Provider fee-refund history is unavailable in the origination ledger schema.',
    ];
    const metrics: Metric[] = [];
    const metric = (
      id: string,
      label: string,
      value: unknown,
      source: string,
      calculation: string,
      timestampField: string | null,
      href?: string,
      status: Metric['status'] = 'AVAILABLE',
      last: unknown = null,
      timeBasis?: string,
    ): Metric => ({
      id,
      label,
      value: text(value),
      source,
      calculation,
      timestampField,
      href,
      status,
      unit: id.endsWith('Count') ? 'count' : 'VND',
      population: 'VND records only for monetary metrics',
      timeBasis:
        timeBasis ?? (timestampField ? 'SELECTED_PERIOD' : 'CURRENT_SNAPSHOT'),
      deduplication:
        'Canonical idempotency/provider reference; one source per economic event',
      reversalTreatment:
        'Exclude non-completed, REVERSED, REFUNDED and repaymentRefunded records; no synthetic reversal history',
      asOf: now.toISOString(),
      lastSyncedAt: null,
      lastEventAt: last instanceof Date ? last.toISOString() : null,
    });
    const tasks = [
      async () => {
        const row = await this.db.sum(
          'platform_fee_transactions',
          { status: 'POSTED', postedAt: during },
          ['grossPrincipal', 'feeAmount'],
          '$loanId',
          'postedAt',
        );
        metrics.push(
          metric(
            'grossDisbursed',
            'Giải ngân gộp đã xác nhận',
            row.grossPrincipalMissing ? null : row.grossPrincipal,
            'platform_fee_transactions',
            'sum grossPrincipal POSTED in selected period',
            'postedAt',
            '/reports?kind=loans',
            row.grossPrincipalMissing ? 'UNAVAILABLE' : 'AVAILABLE',
            row.last,
          ),
        );
        metrics.push(
          metric(
            'platformFee',
            'Phí nền tảng đã thu',
            row.feeAmountMissing ? null : row.feeAmount,
            'platform_fee_transactions',
            'sum feeAmount POSTED; fee configuration is excluded',
            'postedAt',
            '/reports?kind=revenue',
            row.feeAmountMissing ? 'UNAVAILABLE' : 'AVAILABLE',
            row.last,
          ),
        );
      },
      async () => {
        const row = await this.db.sum(
          'financial_movements',
          {
            currency: 'VND',
            type: 'BORROWER_DISBURSEMENT',
            status: 'COMPLETED',
            completedAt: during,
          },
          ['amount'],
          EVENT_KEY,
          'completedAt',
        );
        metrics.push(
          metric(
            'netDisbursed',
            'Người vay thực nhận',
            row.amountMissing ? null : row.amount,
            'financial_movements',
            'sum COMPLETED BORROWER_DISBURSEMENT; gross and net are independent',
            'completedAt',
            '/reports?kind=disbursements',
            row.amountMissing ? 'UNAVAILABLE' : 'AVAILABLE',
            row.last,
          ),
        );
      },
      async () => {
        const row = await this.db.sum(
          'payments',
          {
            type: 'REPAYMENT',
            status: 'COMPLETED',
            repaymentRefunded: { $ne: true },
            completedAt: during,
          },
          [
            'amount',
            'principalAmount',
            'interestAmount',
            'feeAmount',
            'penaltyAmount',
            'earlySettlementFeeAmount',
          ],
          REPAYMENT_KEY,
          'completedAt',
        );
        for (const [id, label, field] of [
          ['repayment', 'Thu nợ người vay', 'amount'],
          ['principalCollected', 'Gốc đã thu', 'principalAmount'],
          ['interestCollected', 'Lãi đã thu', 'interestAmount'],
          ['feesCollected', 'Phí trong thu nợ', 'feeAmount'],
          [
            'earlySettlementCollected',
            'Phí tất toán trước hạn đã thu',
            'earlySettlementFeeAmount',
          ],
          [
            'overdueCollected',
            'Provider penalty bucket đã thu',
            'penaltyAmount',
          ],
        ]) {
          metrics.push(
            metric(
              id,
              label,
              row[`${field}Missing`] ? null : row[field],
              'payments',
              `sum ${field}, type REPAYMENT COMPLETED; recipient of charges is not inferred`,
              'completedAt',
              '/reports?kind=repayments',
              row[`${field}Missing`] ? 'UNAVAILABLE' : 'AVAILABLE',
              row.last,
            ),
          );
        }
      },
      async () => {
        const row = await this.db.sum(
          'payments',
          { type: 'INVESTOR_RETURN', status: 'COMPLETED', completedAt: during },
          [
            'amount',
            'principalAmount',
            'interestAmount',
            'earlySettlementFeeAmount',
          ],
          PAYOUT_KEY,
          'completedAt',
        );
        for (const [id, label, field] of [
          ['investorPayout', 'Đã trả nhà đầu tư', 'amount'],
          ['investorInterest', 'Lãi thực trả nhà đầu tư', 'interestAmount'],
          ['investorPrincipal', 'Gốc trả nhà đầu tư', 'principalAmount'],
          [
            'investorCompensation',
            'Bù đắp tất toán đã trả nhà đầu tư',
            'earlySettlementFeeAmount',
          ],
        ])
          metrics.push(
            metric(
              id,
              label,
              row[`${field}Missing`] ? null : row[field],
              'payments',
              `sum ${field}, COMPLETED INVESTOR_RETURN; excludes unpaid allocations`,
              'completedAt',
              '/reports?kind=payouts',
              row[`${field}Missing`] ? 'UNAVAILABLE' : 'AVAILABLE',
              row.last,
            ),
          );
      },
      async () => {
        const [row] = await this.db.aggregate('loans', [
          { $match: { status: 'FUNDING', currency: 'VND' } },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              target: { $sum: decimal('amount') },
              funded: { $sum: decimal('fundedAmount') },
              reserved: { $sum: decimal('reservedFundingAmount') },
              remaining: {
                $sum: {
                  $max: [
                    { $subtract: [decimal('amount'), decimal('fundedAmount')] },
                    0,
                  ],
                },
              },
              expiring: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $ne: ['$fundingExpiresAt', null] },
                        {
                          $lte: [
                            '$fundingExpiresAt',
                            new Date(now.getTime() + 3 * 86_400_000),
                          ],
                        },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ]);
        for (const [id, label, field] of [
          ['fundingCount', 'Khoản đang gọi vốn', 'count'],
          ['fundingTarget', 'Mục tiêu gọi vốn', 'target'],
          ['fundingFunded', 'Vốn đã gọi', 'funded'],
          ['fundingRemaining', 'Vốn còn thiếu', 'remaining'],
          ['fundingReserved', 'Vốn đang xử lý', 'reserved'],
          ['expiringCount', 'Funding hết hạn trong 3 ngày', 'expiring'],
        ])
          metrics.push(
            metric(
              id,
              label,
              row?.[field] ?? '0',
              'loans',
              'FUNDING snapshot; fundedAmount excludes secondary transfers; reserved is separate',
              null,
              id === 'expiringCount'
                ? '/loan-applications?status=FUNDING&fundingDeadlineDays=3'
                : '/loan-applications?status=FUNDING',
            ),
          );
      },
      async () => {
        const count = await this.analyticsBalances.countCustomerAccounts();
        metrics.push(
          metric(
            'customerCount',
            'Tổng người dùng',
            String(count),
            'users',
            'Count distinct user documents with primaryRole or roles BORROWER/INVESTOR; exclude deletedAt accounts',
            null,
            undefined,
          ),
        );
      },
      async () => {
        const count = await this.analyticsBalances.countSignedLoanContracts();
        metrics.push(
          metric(
            'signedLoanContractCount',
            'Tổng hợp đồng vay',
            String(count),
            'contracts',
            'Count distinct loanId for active funded loan agreements with finalized borrower acceptance or matching signed version/hash evidence; drafts and cancelled contracts excluded',
            null,
            undefined,
          ),
        );
      },
      async () => {
        const row = await this.analyticsBalances.principalSnapshot();
        const disbursementAvailable = Number(row.disbursedMissing ?? 0) === 0;
        const outstandingAvailable =
          disbursementAvailable &&
          Number(row.repaymentMissing ?? 0) === 0 &&
          Number(row.overpaidLoans ?? 0) === 0;
        metrics.push(
          metric(
            'totalDisbursed',
            'Tổng tiền giải ngân',
            disbursementAvailable ? row.disbursed : null,
            'loans',
            'All-history sum grossPrincipal (fallback amount) for loans with disbursementStatus COMPLETED; one persisted loan per successful disbursement',
            null,
            undefined,
            disbursementAvailable ? 'AVAILABLE' : 'UNAVAILABLE',
            null,
            'ALL_HISTORY',
          ),
        );
        metrics.push(
          metric(
            'outstandingPrincipal',
            'Tổng dư nợ hiện tại',
            outstandingAvailable ? row.outstandingPrincipal : null,
            'loans + payments',
            'sum principal from completed disbursements minus deduplicated principalAmount from completed, non-refunded REPAYMENT records; current query-time balance',
            null,
            '/loan-applications?status=ACTIVE',
            outstandingAvailable ? 'AVAILABLE' : 'UNAVAILABLE',
          ),
        );
      },
    ];
    const results = await Promise.allSettled(tasks.map((task) => task()));
    const groups = [
      [
        ['grossDisbursed', 'Giải ngân gộp đã xác nhận'],
        ['platformFee', 'Phí nền tảng đã thu'],
      ],
      [['netDisbursed', 'Người vay thực nhận']],
      [
        ['repayment', 'Thu nợ người vay'],
        ['principalCollected', 'Gốc đã thu'],
        ['interestCollected', 'Lãi đã thu'],
        ['feesCollected', 'Phí trong thu nợ'],
        ['earlySettlementCollected', 'Phí tất toán trước hạn đã thu'],
        ['overdueCollected', 'Provider penalty bucket đã thu'],
      ],
      [
        ['investorPayout', 'Đã trả nhà đầu tư'],
        ['investorInterest', 'Lãi thực trả nhà đầu tư'],
        ['investorPrincipal', 'Gốc trả nhà đầu tư'],
        ['investorCompensation', 'Bù đắp tất toán đã trả nhà đầu tư'],
      ],
      [
        ['fundingCount', 'Khoản đang gọi vốn'],
        ['fundingTarget', 'Mục tiêu gọi vốn'],
        ['fundingFunded', 'Vốn đã gọi'],
        ['fundingRemaining', 'Vốn còn thiếu'],
        ['fundingReserved', 'Vốn đang xử lý'],
        ['expiringCount', 'Funding hết hạn trong 3 ngày'],
      ],
      [['customerCount', 'Tổng người dùng']],
      [['signedLoanContractCount', 'Tổng hợp đồng vay']],
      [
        ['totalDisbursed', 'Tổng tiền giải ngân'],
        ['outstandingPrincipal', 'Tổng dư nợ hiện tại'],
      ],
    ];
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        warnings.push(`Metric source ${index + 1} unavailable`);
        for (const [id, label] of groups[index])
          if (!metrics.some((item) => item.id === id))
            metrics.push(
              metric(
                id,
                label,
                null,
                'SOURCE_UNAVAILABLE',
                'Source query failed; value is unknown',
                index < 4 ? 'completedAt' : null,
                undefined,
                'UNAVAILABLE',
                null,
                id === 'totalDisbursed' ? 'ALL_HISTORY' : undefined,
              ),
            );
      }
    });
    const sectionNames = [
      'operations',
      'applications',
      'userGrowth',
      'lifecycle',
      'risk',
      'loanWatch',
      'cashflow',
      'fees',
      'aiRisk',
    ];
    const sectionResults: PromiseSettledResult<Doc[]>[] =
      await Promise.allSettled([
        this.analyticsOperations.operationalCounts(),
        this.analyticsSeries.series('loans', {}, 'createdAt', null, query),
        this.analyticsSeries.userGrowth(query),
        this.db.aggregate('loans', [
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        this.analyticsSeries.risk(),
        this.analyticsSeries.loanWatch(now),
        this.analyticsSeries.cashflow(query),
        this.analyticsSeries.series(
          'platform_fee_transactions',
          { status: 'POSTED' },
          'postedAt',
          'feeAmount',
          query,
        ),
        this.db.aggregate('loans', [
          {
            $group: {
              _id: { $ifNull: ['$aiRiskLevel', 'UNSCORED'] },
              count: { $sum: 1 },
            },
          },
        ]),
      ]);
    const sections = Object.fromEntries(
      sectionResults.map((result, index) => {
        if (result.status === 'rejected')
          warnings.push(
            `${sectionNames[index]} unavailable; no zero is inferred`,
          );
        return [
          sectionNames[index],
          result.status === 'fulfilled' ? 'AVAILABLE' : 'UNAVAILABLE',
        ];
      }),
    );
    const [
      operations,
      applications,
      userGrowth,
      lifecycle,
      risk,
      loanWatch,
      cashflow,
      fees,
      aiRisk,
    ] = sectionResults.map((result) =>
      result.status === 'fulfilled' ? result.value : [],
    );
    const order = groups.flat().map(([id]) => id);
    metrics.sort(
      (left, right) => order.indexOf(left.id) - order.indexOf(right.id),
    );
    return {
      asOf: now.toISOString(),
      timezone: TIMEZONE,
      currency: 'VND',
      period: { from: period.from, to: period.to, bucket: period.bucket },
      dataSource: 'MongoDB confirmed ledgers and stored workflow state',
      lastSyncedAt: null,
      metrics,
      operations: operations as {
        id: string;
        source: string;
        count: number;
        href: string;
        timeBasis: string;
      }[],
      applications: applications as { date: string; value: string }[],
      userGrowth: userGrowth as {
        date: string;
        borrowers: string;
        investors: string;
      }[],
      lifecycle: lifecycle as { _id: string; count: number }[],
      risk: risk as {
        bucket: string;
        count: number;
        defaulted: number;
        storedPrincipal: string | null;
        status: string;
        penaltyOutstanding: null;
      }[],
      loanWatch: (loanWatch[0] ?? null) as {
        dueSoonCount: number | null;
        overdueCount: number | null;
        needsReviewCount: number;
        servicingAvailable: boolean;
        servicingLoanCount: number;
        freshServicingLoanCount: number;
        servicingAsOf: string | null;
        dueSoonWindowDays: number;
      } | null,
      cashflow: cashflow as {
        date: string;
        disbursement: string;
        repayment: string;
        principalCollected: string;
        payout: string;
      }[],
      fees: fees as { date: string; value: string }[],
      aiRisk: aiRisk as { _id: string; count: number }[],
      sections,
      warnings,
      unavailableMetrics: metrics
        .filter((item) => item.status === 'UNAVAILABLE')
        .map((item) => item.id),
    };
  }
}
