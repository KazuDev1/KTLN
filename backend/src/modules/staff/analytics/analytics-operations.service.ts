import { Injectable } from '@nestjs/common';
import { type Doc } from './analytics-aggregation';
import { AnalyticsQueryDto } from './analytics-query.dto';
import { REVIEW, SERVICING, queuePipeline } from './analytics-queue';
import { AnalyticsRepository } from './analytics.repository';
import type { QueueItem } from './analytics.types';
@Injectable()
export class AnalyticsOperationsService {
  constructor(private readonly db: AnalyticsRepository) {}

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
          status: 'APPLICATION',
          applicationStep: { $in: ['RECEIVED', 'REVIEW'] },
        },
        '/loan-applications?aiRiskLevel=HIGH',
      ],
      ['ekyc', 'ekyc_profiles', { status: 'SUBMITTED' }, '/ekyc-reviews'],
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
        count: await this.db.collection(source).countDocuments(match, {
          maxTimeMS: 15_000,
        }),
        timeBasis: 'CURRENT_SNAPSHOT',
      })),
    );
  }

  async queue(query: AnalyticsQueryDto) {
    const now = new Date();
    const [result] = await this.db.aggregate<{
      items: QueueItem[];
      total: { count: number }[];
      aging: { _id: string; count: number }[];
    }>('loans', [
      ...queuePipeline(),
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

  async policyHistory() {
    const [versions, snapshots] = await Promise.all([
      this.db.aggregate('overdue_policy_versions', [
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
      this.db.aggregate('loans', [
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
