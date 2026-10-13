import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Types, type Connection } from 'mongoose';
import {
  AnalyticsQueryDto,
  REPORT_KINDS,
  resolvePeriod,
  TIMEZONE,
} from './analytics-query.dto';
import type { ReportKind } from './analytics-query.dto';
import type { Metric, QueueItem } from './analytics.types';
import { PRIMARY_COMMITTED_FILTER } from '@modules/investment/investment-source';

type Doc = Record<string, any>;
const EVENT_KEY = {
  $ifNull: ['$idempotencyKey', { $ifNull: ['$id', '$_id'] }],
};
const REPAYMENT_KEY = {
  $ifNull: ['$fineractRepaymentTransactionId', EVENT_KEY],
};
const PAYOUT_KEY = {
  $ifNull: [
    '$providerTransactionId',
    { $ifNull: ['$financialMovementId', EVENT_KEY] },
  ],
};
const SERVICING = { status: { $in: ['ACTIVE', 'OVERDUE'] } };
const REVIEW = {
  $and: [
    {
      status: { $in: ['SUBMITTED', 'CREDIT_ASSESSMENT'] },
      applicationSignatureStatus: 'SIGNED',
    },
    {
      $or: [
        { requiresHumanDecision: true },
        { requiresHumanDecision: { $exists: false } },
      ],
    },
    {
      $or: [
        { decisionOutcome: 'PENDING' },
        { decisionOutcome: null },
        { decisionOutcome: { $exists: false } },
      ],
    },
    {
      $nor: [
        { status: 'PENDING_SIGNATURE' },
        { status: 'SUBMITTED', applicationSignatureStatus: { $ne: 'SIGNED' } },
      ],
    },
  ],
};
const decimal = (field: string) => ({
  $convert: { input: `$${field}`, to: 'decimal', onError: null, onNull: null },
});
/** Inspect every lifecycle record before period/status filtering: a later reversal
 * must invalidate an earlier completed retry, including outside the period. */
const financialPipeline = (
  match: Doc,
  key: Doc | string,
  fields: string[],
): Doc[] => {
  const candidates = { ...match };
  for (const field of [
    'status',
    'completedAt',
    'postedAt',
    'repaymentRefunded',
  ])
    delete candidates[field];
  const success = { $in: ['$status', ['COMPLETED', 'POSTED']] };
  const deduplicate = (groupKey: Doc | string): Doc[] => [
    { $sort: { __analyticsSuccess: -1, completedAt: 1, postedAt: 1, _id: 1 } },
    {
      $group: {
        _id: groupKey,
        record: { $first: '$$ROOT' },
        variants: {
          $addToSet: {
            $cond: [
              success,
              [
                ...fields.map(decimal),
                key,
                { $ifNull: ['$loanId', null] },
                { $ifNull: ['$investmentId', null] },
              ],
              null,
            ],
          },
        },
        inheritedConflict: { $max: { $cond: ['$__analyticsConflict', 1, 0] } },
        excluded: {
          $max: {
            $cond: [
              {
                $or: [
                  { $in: ['$status', ['REVERSED', 'REFUNDED']] },
                  { $eq: ['$repaymentRefunded', true] },
                  { $eq: ['$__analyticsExcluded', 1] },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
    {
      $replaceRoot: {
        newRoot: {
          $mergeObjects: [
            '$record',
            {
              __analyticsConflict: {
                $or: [
                  { $eq: ['$inheritedConflict', 1] },
                  {
                    $gt: [
                      {
                        $size: {
                          $filter: {
                            input: '$variants',
                            as: 'variant',
                            cond: { $ne: ['$$variant', null] },
                          },
                        },
                      },
                      1,
                    ],
                  },
                ],
              },
              __analyticsExcluded: '$excluded',
            },
          ],
        },
      },
    },
  ];
  return [
    { $match: candidates },
    { $set: { __analyticsSuccess: { $cond: [success, 1, 0] } } },
    // Client/event key is an additional identity constraint even when provider
    // references exist; do not hide a conflicting retry by changing reference.
    ...(key === EVENT_KEY ? [] : deduplicate(EVENT_KEY)),
    ...deduplicate(key),
    { $match: { ...match, __analyticsExcluded: 0 } },
  ];
};
const text = (value: unknown): string | null => {
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint'
  )
    return String(value);
  if (value instanceof Types.Decimal128) return value.toString();
  return null;
};

/** Read-only Mongo aggregations. No provider calls, worker execution or business writes. */
@Injectable()
export class StaffAnalyticsService {
  constructor(@InjectConnection() private readonly connection: Connection) {}
  private collection(name: string) {
    return this.connection.db!.collection(name);
  }
  private async aggregate<T extends Doc = Doc>(name: string, pipeline: Doc[]) {
    return this.collection(name)
      .aggregate<T>(pipeline, { maxTimeMS: 15_000, allowDiskUse: true })
      .toArray();
  }

  private async sum(
    name: string,
    match: Doc,
    fields: string[],
    key: Doc | string,
    timestamp?: string,
  ) {
    const grouped: Doc = { _id: null, count: { $sum: 1 } };
    for (const field of fields) {
      grouped[field] = { $sum: `$${field}` };
      grouped[`${field}Missing`] = {
        $sum: {
          $cond: [
            { $or: [{ $eq: [`$${field}`, null] }, '$__analyticsConflict'] },
            1,
            0,
          ],
        },
      };
    }
    if (timestamp) grouped.last = { $max: `$${timestamp}` };
    const [row] = await this.aggregate(name, [
      ...financialPipeline(match, key, fields),
      {
        $set: Object.fromEntries(
          fields.map((field) => [field, decimal(field)]),
        ),
      },
      { $group: grouped },
    ]);
    return (
      row ?? {
        count: 0,
        ...Object.fromEntries(
          fields.flatMap((field) => [
            [field, '0'],
            [`${field}Missing`, 0],
          ]),
        ),
      }
    );
  }

  /** All-history customer ledger summary; same reversal/conflict rules as Dashboard. */
  async customerFinancialSummary(
    userId: string,
    kind: 'borrower' | 'investor',
  ) {
    const fields = [
      'amount',
      'principalAmount',
      'interestAmount',
      'earlySettlementFeeAmount',
    ];
    // Legacy payment schema has no currency. Match the existing Dashboard's
    // persisted VND settlement convention, while excluding explicit other currencies.
    const row = await this.sum(
      'payments',
      {
        userId,
        currency: { $in: ['VND', null] },
        type: kind === 'borrower' ? 'REPAYMENT' : 'INVESTOR_RETURN',
        status: 'COMPLETED',
        ...(kind === 'borrower' ? { repaymentRefunded: { $ne: true } } : {}),
      },
      fields,
      kind === 'borrower' ? REPAYMENT_KEY : PAYOUT_KEY,
      'completedAt',
    );
    const metrics = fields.map((field) => ({
      id: field,
      value: row[`${field}Missing`] ? null : String(row[field]),
      status: row[`${field}Missing`] ? 'UNAVAILABLE' : 'AVAILABLE',
      source: 'payments',
      timeBasis: 'all history; completedAt',
      currency: 'VND',
      lastEventAt: row.last instanceof Date ? row.last.toISOString() : null,
    }));
    if (kind === 'investor') {
      // Position IDs have a unique schema index; primary commitment is not a payment status.
      const [primaryRow] = await this.aggregate('investments', [
        {
          $match: {
            investorId: userId,
            currency: 'VND',
            ...PRIMARY_COMMITTED_FILTER,
          },
        },
        {
          $group: {
            _id: null,
            amount: { $sum: decimal('amount') },
            amountMissing: {
              $sum: { $cond: [{ $eq: [decimal('amount'), null] }, 1, 0] },
            },
          },
        },
      ]);
      const primary = primaryRow ?? { amount: '0', amountMissing: 0 };
      metrics.push({
        id: 'primaryInvestment',
        value: primary.amountMissing ? null : String(primary.amount),
        status: primary.amountMissing ? 'UNAVAILABLE' : 'AVAILABLE',
        source: 'investments',
        timeBasis:
          'historical committed primary funding; secondary positions excluded',
        currency: 'VND',
        lastEventAt: null,
      });
    }
    return {
      metrics,
      asOf: new Date().toISOString(),
      sourceStatus: 'LOCAL',
      balance: null,
      warnings: [
        'Local evidence only. No live balance or outstanding principal is inferred. Early settlement compensation is separate from interest.',
      ],
    };
  }

  async overview(query: AnalyticsQueryDto, includeActivity = false) {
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
      timeBasis: timestampField ? 'SELECTED_PERIOD' : 'CURRENT_SNAPSHOT',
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
        const row = await this.sum(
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
            null,
            'Authoritative Fineract disbursement events (not persisted)',
            'Fee-ledger grossPrincipal is settlement context, not a complete authoritative disbursement population; core verification unavailable',
            'actualDisbursementDate',
            '/reports?kind=loans',
            'UNAVAILABLE',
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
        const row = await this.sum(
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
        const row = await this.sum(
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
        const row = await this.sum(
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
        const [row] = await this.aggregate('loans', [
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
        const servicingCount = await this.collection('loans').countDocuments(
          SERVICING,
          { maxTimeMS: 15_000 },
        );
        metrics.push(
          metric(
            'outstandingPrincipal',
            'Dư nợ gốc hiện tại',
            servicingCount === 0 ? '0' : null,
            'loans / Fineract',
            'Live servicing balance requires per-loan provider synchronization evidence; no such timestamp is persisted',
            null,
            '/loan-applications?status=ACTIVE',
            servicingCount === 0 ? 'AVAILABLE' : 'UNAVAILABLE',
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
        ['outstandingPrincipal', 'Dư nợ gốc hiện tại'],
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
                index === 4 ? null : 'completedAt',
                undefined,
                'UNAVAILABLE',
              ),
            );
      }
    });
    const sectionNames = [
      'operations',
      'applications',
      'lifecycle',
      'risk',
      'cashflow',
      'fees',
      'activity',
      'aiRisk',
    ];
    const sectionResults = await Promise.allSettled<Doc[]>([
      this.operationalCounts(),
      this.series('loans', {}, 'createdAt', null, query),
      this.aggregate('loans', [
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.risk(),
      this.cashflow(query),
      this.series(
        'platform_fee_transactions',
        { status: 'POSTED' },
        'postedAt',
        'feeAmount',
        query,
      ),
      includeActivity ? this.recentActivity() : Promise.resolve([]),
      this.aggregate('loans', [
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
      lifecycle,
      risk,
      cashflow,
      fees,
      activity,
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
      lifecycle: lifecycle as { _id: string; count: number }[],
      risk: risk as {
        bucket: string;
        count: number;
        defaulted: number;
        storedPrincipal: string;
        status: string;
        penaltyOutstanding: null;
      }[],
      cashflow: cashflow as {
        date: string;
        disbursement: string;
        repayment: string;
        payout: string;
      }[],
      fees: fees as { date: string; value: string }[],
      activity,
      aiRisk: aiRisk as { _id: string; count: number }[],
      sections,
      warnings,
      unavailableMetrics: metrics
        .filter((item) => item.status === 'UNAVAILABLE')
        .map((item) => item.id),
    };
  }

  async operationalCounts() {
    const specs: [string, string, Doc, string][] = [
      [
        'review',
        'loans',
        REVIEW,
        '/loan-applications?reviewScope=NEEDS_REVIEW&reviewReadyOnly=true',
      ],
      ['borrowers', 'borrower_profiles', {}, '/borrowers'],
      ['investors', 'investor_profiles', {}, '/investors'],
      [
        'active',
        'loans',
        { status: 'ACTIVE' },
        '/loan-applications?status=ACTIVE',
      ],
      [
        'highRisk',
        'loans',
        {
          aiRiskLevel: 'HIGH',
          status: { $in: ['SUBMITTED', 'CREDIT_ASSESSMENT'] },
        },
        '/loan-applications?aiRiskLevel=HIGH',
      ],
      ['ekyc', 'ekyc_profiles', { status: 'PENDING' }, '/ekyc-reviews'],
      [
        'funding',
        'loans',
        { status: 'FUNDING' },
        '/loan-applications?status=FUNDING',
      ],
      [
        'funded',
        'loans',
        { status: 'FUNDED' },
        '/loan-applications?status=FUNDED',
      ],
      [
        'disbursementFailed',
        'loans',
        { disbursementStatus: { $in: ['FAILED', 'RECONCILIATION_REQUIRED'] } },
        '/dashboard?queueKind=DISBURSEMENT#action-center',
      ],
      [
        'refund',
        'refund_items',
        {
          status: {
            $in: ['PENDING', 'PROCESSING', 'FAILED', 'RECONCILIATION_REQUIRED'],
          },
        },
        '/dashboard?queueKind=REFUND#action-center',
      ],
      [
        'payout',
        'payments',
        {
          type: 'INVESTOR_RETURN',
          status: { $in: ['PENDING', 'PROCESSING', 'FAILED'] },
        },
        '/payments',
      ],
      [
        'overdue',
        'loans',
        { ...SERVICING, overdueDays: { $gt: 0 } },
        '/loan-applications?overdueOnly=true',
      ],
      [
        'defaulted',
        'loans',
        { ...SERVICING, repaymentStatus: 'DEFAULTED' },
        '/loan-applications?repaymentStatus=DEFAULTED',
      ],
      [
        'exit',
        'investor_exit_requests',
        { status: { $in: ['FAILED', 'PAYMENT_PENDING', 'TRANSFER_PENDING'] } },
        '/investor-exits',
      ],
      [
        'settlement',
        'investor_settlement_requests',
        {
          status: {
            $in: ['FAILED', 'STALE_REQUIRES_REVIEW', 'RECONCILIATION_REQUIRED'],
          },
        },
        '/investor-settlements',
      ],
    ];
    return Promise.all(
      specs.map(async ([id, source, match, href]) => ({
        id,
        source,
        href,
        count: await this.collection(source).countDocuments(match, {
          maxTimeMS: 15_000,
        }),
        timeBasis: 'CURRENT_SNAPSHOT',
      })),
    );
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
    const rows = await this.aggregate(collection, [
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
    const buckets = new Map<string, string>();
    for (
      let date = new Date(period.start);
      date < period.end;
      date = new Date(date.getTime() + 86_400_000)
    ) {
      const local = new Date(date.getTime() + 7 * 3_600_000);
      if (unit === 'week')
        local.setUTCDate(local.getUTCDate() - ((local.getUTCDay() + 6) % 7));
      if (unit === 'month') local.setUTCDate(1);
      const label = local.toISOString().slice(0, 10);
      buckets.set(new Date(`${label}T00:00:00+07:00`).toISOString(), label);
    }
    return [...buckets].map(([key, date]) => ({
      date,
      value: values.get(key) ?? '0',
    }));
  }

  private async cashflow(query: AnalyticsQueryDto) {
    const [disbursement, repayment, payout] = await Promise.all([
      this.series(
        'financial_movements',
        { type: 'BORROWER_DISBURSEMENT', status: 'COMPLETED', currency: 'VND' },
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
      payout: payout[index].value,
    }));
  }

  private async risk() {
    return this.aggregate('loans', [
      { $match: { ...SERVICING, overdueDays: { $gt: 0 } } },
      {
        $group: {
          _id: {
            $switch: {
              branches: [5, 30, 60, 90].map((max, index) => ({
                case: { $lte: ['$overdueDays', max] },
                then: ['1–5', '6–30', '31–60', '61–90'][index],
              })),
              default: '91+',
            },
          },
          count: { $sum: 1 },
          defaulted: {
            $sum: { $cond: [{ $eq: ['$repaymentStatus', 'DEFAULTED'] }, 1, 0] },
          },
          storedPrincipal: { $sum: decimal('outstandingPrincipal') },
        },
      },
      {
        $project: {
          _id: 0,
          bucket: '$_id',
          count: 1,
          defaulted: 1,
          storedPrincipal: { $toString: '$storedPrincipal' },
          status: { $literal: 'STALE' },
          penaltyOutstanding: { $literal: null },
        },
      },
    ]);
  }

  private issuePipeline(
    match: Doc,
    kind: string,
    priority: number,
    date: string,
    href: string,
    loanTarget = false,
  ): Doc[] {
    return [
      { $match: match },
      {
        $project: {
          _id: 0,
          id: { $concat: [kind, ':', { $toString: '$id' }] },
          targetId: '$id',
          loanId: loanTarget ? '$id' : '$loanId',
          kind: { $literal: kind },
          priority: { $literal: priority },
          amount: {
            $convert: {
              input: '$amount',
              to: 'string',
              onError: null,
              onNull: null,
            },
          },
          amountCurrency: {
            $ifNull: [
              '$currency',
              {
                $literal: [
                  'PAYOUT',
                  'INVESTOR_EXIT',
                  'INVESTOR_SETTLEMENT',
                ].includes(kind)
                  ? 'VND'
                  : null,
              },
            ],
          },
          amountBasis: {
            $literal: loanTarget
              ? 'ORIGINAL_LOAN_PRINCIPAL'
              : 'WORKFLOW_AMOUNT',
          },
          status: 1,
          occurredAt: { $ifNull: [`$${date}`, null] },
          href: loanTarget
            ? { $concat: ['/loan-applications/', '$id'] }
            : { $literal: href },
        },
      },
    ];
  }

  private queuePipeline(): Doc[] {
    const loans: [Doc, string, number, string][] = [
      [
        { disbursementStatus: { $in: ['FAILED', 'RECONCILIATION_REQUIRED'] } },
        'DISBURSEMENT',
        0,
        'disbursementLastAttemptAt',
      ],
      [
        { ...SERVICING, repaymentStatus: 'DEFAULTED' },
        'DEFAULTED',
        1,
        'defaultedAt',
      ],
      [
        {
          ...SERVICING,
          overdueDays: { $gt: 0 },
          repaymentStatus: { $ne: 'DEFAULTED' },
        },
        'OVERDUE',
        1,
        '__unavailableWorkflowStart',
      ],
      [
        {
          status: 'FUNDING',
          fundingExpiresAt: { $lte: new Date(Date.now() + 3 * 86_400_000) },
        },
        'FUNDING_DEADLINE',
        1,
        'fundingStartedAt',
      ],
      [REVIEW, 'LOAN_REVIEW', 2, 'submittedAt'],
    ];
    const pipeline = this.issuePipeline(...loans[0], '', true);
    for (const spec of loans.slice(1))
      pipeline.push({
        $unionWith: {
          coll: 'loans',
          pipeline: this.issuePipeline(...spec, '', true),
        },
      });
    const extra: [string, Doc, string, number, string, string][] = [
      [
        'financial_movements',
        { status: { $in: ['FAILED', 'COMPENSATION_REQUIRED'] } },
        'MOVEMENT',
        0,
        'lastAttemptAt',
        '/reports?kind=operations',
      ],
      [
        'refund_items',
        {
          status: {
            $in: ['PENDING', 'PROCESSING', 'FAILED', 'RECONCILIATION_REQUIRED'],
          },
        },
        'REFUND',
        0,
        'createdAt',
        '/reports?kind=operations',
      ],
      [
        'payments',
        {
          type: 'INVESTOR_RETURN',
          status: { $in: ['PENDING', 'PROCESSING', 'FAILED'] },
        },
        'PAYOUT',
        0,
        'dueAt',
        '/payments',
      ],
      [
        'investor_exit_requests',
        { status: { $in: ['FAILED', 'PAYMENT_PENDING', 'TRANSFER_PENDING'] } },
        'INVESTOR_EXIT',
        1,
        'createdAt',
        '/investor-exits',
      ],
      [
        'investor_settlement_requests',
        {
          status: {
            $in: ['FAILED', 'STALE_REQUIRES_REVIEW', 'RECONCILIATION_REQUIRED'],
          },
        },
        'INVESTOR_SETTLEMENT',
        1,
        'createdAt',
        '/investor-settlements',
      ],
      [
        'ekyc_profiles',
        { status: 'PENDING' },
        'EKYC_REVIEW',
        2,
        'submittedAt',
        '/ekyc-reviews',
      ],
    ];
    for (const [coll, match, kind, priority, date, href] of extra)
      pipeline.push({
        $unionWith: {
          coll,
          pipeline: this.issuePipeline(match, kind, priority, date, href),
        },
      });
    return pipeline;
  }

  async queue(query: AnalyticsQueryDto) {
    const now = new Date();
    const [result] = await this.aggregate<{
      items: QueueItem[];
      total: { count: number }[];
      aging: { _id: string; count: number }[];
    }>('loans', [
      ...this.queuePipeline(),
      ...(query.issueKind ? [{ $match: { kind: query.issueKind } }] : []),
      {
        $set: {
          ageHours: {
            $cond: [
              { $ne: ['$occurredAt', null] },
              {
                $max: [
                  0,
                  { $divide: [{ $subtract: [now, '$occurredAt'] }, 3_600_000] },
                ],
              },
              null,
            ],
          },
        },
      },
      {
        $facet: {
          items: [
            { $sort: { priority: 1, occurredAt: 1, id: 1 } },
            { $skip: (query.page - 1) * query.limit },
            { $limit: query.limit },
          ],
          total: [{ $count: 'count' }],
          aging: [
            {
              $group: {
                _id: {
                  $switch: {
                    branches: [
                      { case: { $eq: ['$ageHours', null] }, then: 'UNKNOWN' },
                      ...[24, 96, 192].map((max, index) => ({
                        case: { $lt: ['$ageHours', max] },
                        then: ['<24h', '1–3d', '4–7d'][index],
                      })),
                    ],
                    default: '>7d',
                  },
                },
                count: { $sum: 1 },
              },
            },
          ],
        },
      },
    ]);
    const items: QueueItem[] = result?.items ?? [];
    for (const item of items)
      if (item.loanId && ['REFUND', 'MOVEMENT', 'PAYOUT'].includes(item.kind))
        item.href = `/loan-applications/${encodeURIComponent(item.loanId)}`;
    return {
      asOf: now.toISOString(),
      items,
      total: result?.total?.[0]?.count ?? 0,
      aging: result?.aging ?? [],
      page: query.page,
      limit: query.limit,
      timeBasis: 'CURRENT_SNAPSHOT',
      warnings: [
        'Unknown workflow start remains unknown; no persisted overdue-start event, so overdue aging is unavailable.',
      ],
    };
  }

  async recentActivity() {
    const rows = await this.aggregate<{
      id: string;
      action: string;
      actorUserId: string;
      targetId: string;
      targetType: string;
      result: string;
      createdAt: Date;
    }>('audit_logs', [
      { $sort: { createdAt: -1 } },
      { $limit: 15 },
      {
        $project: {
          _id: 0,
          id: 1,
          action: 1,
          actorUserId: 1,
          targetId: 1,
          targetType: 1,
          result: 1,
          createdAt: 1,
        },
      },
    ]);
    return rows.map((row) => ({
      ...row,
      href:
        row.targetType === 'LOAN'
          ? `/loan-applications/${encodeURIComponent(row.targetId)}`
          : '/audit-logs',
    }));
  }

  reportDefinition(kind: string, query: AnalyticsQueryDto) {
    if (!REPORT_KINDS.includes(kind as ReportKind))
      throw new BadRequestException('Unknown report');
    const period = resolvePeriod(query);
    const during = { $gte: period.start, $lt: period.end };
    const loanFields: Doc = {
      _id: 0,
      id: 1,
      status: 1,
      repaymentStatus: 1,
      createdAt: 1,
      submittedAt: 1,
      approvedAt: 1,
      actualDisbursementDate: 1,
      amount: { $toString: '$amount' },
      fundedAmount: { $toString: '$fundedAmount' },
      reservedFundingAmount: { $toString: '$reservedFundingAmount' },
      remainingFundingAmount: {
        $toString: {
          $max: [
            { $subtract: [decimal('amount'), decimal('fundedAmount')] },
            0,
          ],
        },
      },
      fundingExpiresAt: 1,
      outstandingPrincipal: { $toString: '$outstandingPrincipal' },
      balanceStatus: { $literal: 'UNVERIFIED_PROVIDER_FRESHNESS' },
      cancellationReason: 1,
      disbursementStatus: 1,
      platformFeePolicyVersion: 1,
      overdueTierId: 1,
      penaltyRuleVersion: 1,
    };
    const definitions: Record<
      ReportKind,
      { collection: string; match: Doc; projection: Doc; timeBasis: string }
    > = {
      loans: {
        collection: 'loans',
        match: { createdAt: during },
        projection: loanFields,
        timeBasis: 'createdAt; current lifecycle, not historical balance',
      },
      funding: {
        collection: 'loans',
        match: { fundingStartedAt: during },
        projection: loanFields,
        timeBasis: 'fundingStartedAt; current funding state',
      },
      repayments: {
        collection: 'payments',
        match: {
          type: 'REPAYMENT',
          status: 'COMPLETED',
          repaymentRefunded: { $ne: true },
          completedAt: during,
        },
        projection: {
          _id: 0,
          id: 1,
          loanId: 1,
          status: 1,
          repaymentMode: 1,
          completedAt: 1,
          amount: { $toString: '$amount' },
          principalAmount: { $toString: '$principalAmount' },
          interestAmount: { $toString: '$interestAmount' },
          feeAmount: { $toString: '$feeAmount' },
          penaltyAmount: { $toString: '$penaltyAmount' },
          earlySettlementFeeAmount: { $toString: '$earlySettlementFeeAmount' },
          fineractRepaymentTransactionId: 1,
          financialMovementId: 1,
          idempotencyKey: 1,
        },
        timeBasis: 'completedAt',
      },
      investments: {
        collection: 'investments',
        match: { createdAt: during },
        projection: {
          _id: 0,
          id: 1,
          loanId: 1,
          status: 1,
          createdAt: 1,
          source: {
            $cond: [
              { $ne: [{ $ifNull: ['$transferOriginId', null] }, null] },
              'SECONDARY_TRANSFER',
              'PRIMARY',
            ],
          },
          amount: { $toString: '$amount' },
          principalReturned: { $toString: '$principalReturned' },
          interestReceived: { $toString: '$interestReceived' },
          primaryCapitalContribution: {
            $toString: {
              $cond: [
                {
                  $and: [
                    { $eq: [{ $ifNull: ['$transferOriginId', null] }, null] },
                    {
                      $in: [
                        '$status',
                        ['CONFIRMED', 'ACTIVE', 'COMPLETED', 'TRANSFERRED'],
                      ],
                    },
                  ],
                },
                decimal('amount'),
                0,
              ],
            },
          },
        },
        timeBasis: 'createdAt; position balances are current snapshots',
      },
      revenue: {
        collection: 'platform_fee_transactions',
        match: { postedAt: during, status: 'POSTED' },
        projection: {
          _id: 0,
          id: 1,
          loanId: 1,
          status: 1,
          postedAt: 1,
          grossPrincipal: { $toString: '$grossPrincipal' },
          feeAmount: { $toString: '$feeAmount' },
          netDisbursement: { $toString: '$netDisbursement' },
        },
        timeBasis:
          'postedAt; platform fees only, recipient of other fees is unverified',
      },
      operations: {
        collection: 'loans',
        match: { occurredAt: during },
        projection: {
          _id: 0,
          id: 1,
          targetId: 1,
          loanId: 1,
          kind: 1,
          priority: 1,
          status: 1,
          amount: 1,
          occurredAt: 1,
          href: 1,
        },
        timeBasis:
          'current workflow issues by persisted workflow-start date; unknown start excluded; full backlog is in Action Center',
      },
      disbursements: {
        collection: 'financial_movements',
        match: {
          currency: 'VND',
          type: 'BORROWER_DISBURSEMENT',
          status: 'COMPLETED',
          completedAt: during,
        },
        projection: {
          _id: 0,
          id: 1,
          loanId: 1,
          type: 1,
          status: 1,
          currency: 1,
          completedAt: 1,
          amount: { $toString: '$amount' },
        },
        timeBasis: 'completedAt; net borrower disbursement only',
      },
      payouts: {
        collection: 'payments',
        match: {
          type: 'INVESTOR_RETURN',
          status: 'COMPLETED',
          completedAt: during,
        },
        projection: {
          _id: 0,
          id: 1,
          loanId: 1,
          investmentId: 1,
          borrowerRepaymentId: 1,
          financialMovementId: 1,
          providerTransactionId: 1,
          idempotencyKey: 1,
          status: 1,
          completedAt: 1,
          amount: { $toString: '$amount' },
          principalAmount: { $toString: '$principalAmount' },
          interestAmount: { $toString: '$interestAmount' },
          earlySettlementFeeAmount: { $toString: '$earlySettlementFeeAmount' },
        },
        timeBasis:
          'completedAt; investor payout distinct from borrower repayment',
      },
    };
    const definition = definitions[kind as ReportKind];
    const dedupKey: Doc | string | null =
      kind === 'repayments'
        ? REPAYMENT_KEY
        : kind === 'payouts'
          ? PAYOUT_KEY
          : kind === 'disbursements'
            ? EVENT_KEY
            : kind === 'revenue'
              ? '$loanId'
              : null;
    const monetaryFields = Object.entries(definition.projection)
      .filter(
        ([, value]) =>
          typeof value === 'object' && value !== null && '$toString' in value,
      )
      .map(([, value]) => String((value as Doc).$toString).slice(1));
    const pipeline: Doc[] = [
      ...(kind === 'operations' ? this.queuePipeline() : []),
      ...(dedupKey
        ? financialPipeline(definition.match, dedupKey, monetaryFields)
        : [{ $match: definition.match }]),
    ];
    return { ...definition, period, pipeline };
  }

  async report(kind: string, query: AnalyticsQueryDto) {
    const definition = this.reportDefinition(kind, query);
    const [result] = await this.aggregate<{
      items: Doc[];
      total: { count: number }[];
      conflicts: { count: number }[];
    }>(definition.collection, [
      ...definition.pipeline,
      {
        $facet: {
          total: [{ $count: 'count' }],
          conflicts: [
            { $match: { __analyticsConflict: true } },
            { $count: 'count' },
          ],
          items: [
            { $sort: { createdAt: -1, id: 1 } },
            { $skip: (query.page - 1) * query.limit },
            { $limit: query.limit },
            { $project: definition.projection },
          ],
        },
      },
    ]);
    if (result?.conflicts?.[0]?.count)
      throw new BadRequestException(
        'Report unavailable: conflicting confirmed event amounts; reconciliation required',
      );
    return {
      kind,
      items: result?.items ?? [],
      total: result?.total?.[0]?.count ?? 0,
      page: query.page,
      limit: query.limit,
      columns: Object.keys(definition.projection).filter(
        (key) => key !== '_id',
      ),
      asOf: new Date().toISOString(),
      period: { from: definition.period.from, to: definition.period.to },
      timezone: TIMEZONE,
      source: definition.collection,
      timeBasis: definition.timeBasis,
      warnings: [
        'Current status; this export is not a historical balance snapshot. Provider-side reversals require upstream reconciliation.',
      ],
    };
  }

  async exportCursor(kind: string, query: AnalyticsQueryDto) {
    const definition = this.reportDefinition(kind, query);
    const [count] = await this.aggregate<{ count: number; conflicts: number }>(
      definition.collection,
      [
        ...definition.pipeline,
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            conflicts: { $sum: { $cond: ['$__analyticsConflict', 1, 0] } },
          },
        },
      ],
    );
    const total: number = count?.count ?? 0;
    if (count?.conflicts)
      throw new BadRequestException(
        'Export unavailable: conflicting confirmed event amounts; reconciliation required',
      );
    if (total > 50_000)
      throw new BadRequestException(
        'Export exceeds 50,000 rows; narrow the period. Nothing is silently truncated.',
      );
    return {
      definition,
      total,
      cursor: this.collection(definition.collection).aggregate(
        [
          ...definition.pipeline,
          { $sort: { id: 1 } },
          { $limit: 50_001 },
          { $project: { ...definition.projection, __analyticsConflict: 1 } },
        ],
        { batchSize: 200, maxTimeMS: 60_000 },
      ),
    };
  }

  async policyHistory() {
    const [versions, snapshots] = await Promise.all([
      this.aggregate('overdue_policy_versions', [
        { $sort: { createdAt: -1 } },
        { $limit: 30 },
        {
          $project: {
            _id: 0,
            id: 1,
            version: 1,
            revision: 1,
            legalPolicyVersion: 1,
            createdAt: 1,
            configuration: 1,
          },
        },
      ]),
      this.aggregate('loans', [
        {
          $match: {
            $or: [
              { platformFeePolicyVersion: { $ne: null } },
              { decisionPolicyVersion: { $ne: null } },
              { penaltyRuleVersion: { $ne: null } },
            ],
          },
        },
        {
          $group: {
            _id: {
              platformFeeVersion: '$platformFeePolicyVersion',
              overdueRule: '$penaltyRuleVersion',
              loanRiskVersion: '$decisionPolicyVersion',
              disbursementPolicyVersion: '$disbursementPolicyVersion',
            },
            loanCount: { $sum: 1 },
            firstObserved: { $min: '$createdAt' },
            lastObserved: { $max: '$createdAt' },
          },
        },
        { $limit: 50 },
      ]),
    ]);
    return {
      versions,
      snapshots,
      asOf: new Date().toISOString(),
      warnings: [
        'Observed loan snapshots are not effective-date history. Funding/credit/risk versions without persisted history are unavailable.',
        'Configuration drift unavailable: no independent comparable core snapshot source.',
      ],
    };
  }
}
