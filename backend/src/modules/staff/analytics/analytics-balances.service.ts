import { PRIMARY_COMMITTED_FILTER } from '@modules/investment/investment-source';
import { Injectable } from '@nestjs/common';
import {
  PAYOUT_KEY,
  REPAYMENT_KEY,
  decimal,
  financialPipeline,
} from './analytics-aggregation';
import { AnalyticsRepository } from './analytics.repository';
@Injectable()
export class AnalyticsBalancesService {
  constructor(private readonly db: AnalyticsRepository) {}

  countCustomerAccounts() {
    return this.db.collection('users').countDocuments(
      {
        deletedAt: null,
        $or: [
          { primaryRole: { $in: ['BORROWER', 'INVESTOR'] } },
          { roles: { $in: ['BORROWER', 'INVESTOR'] } },
        ],
      },
      { maxTimeMS: 15_000 },
    );
  }

  async countSignedLoanContracts() {
    const [row] = await this.db.aggregate<{ count: number }>('contracts', [
      {
        $match: {
          type: 'LOAN',
          status: 'ACTIVE',
          loanId: { $type: 'string', $ne: '' },
          $or: [
            {
              scope: 'FUNDED',
              finalizedAt: { $type: 'date' },
              'borrowerAcceptance.signedAt': { $type: 'date' },
            },
            {
              scope: { $in: ['FUNDED', null] },
              signedAt: { $type: 'date' },
              signedByUserId: { $type: 'string' },
              $expr: {
                $and: [
                  { $eq: ['$signedContractHash', '$documentHash'] },
                  { $eq: ['$signedContractVersion', '$version'] },
                ],
              },
            },
          ],
        },
      },
      { $group: { _id: '$loanId' } },
      { $count: 'count' },
    ]);
    return row?.count ?? 0;
  }

  /**
   * All-history loan principal and current remaining principal. A successful
   * loan disbursement is persisted once on the loan; borrower repayment
   * principal is deduplicated across payment retries and reversal evidence.
   */
  async principalSnapshot() {
    const repaymentMatch = {
      currency: { $in: ['VND', null] },
      type: 'REPAYMENT',
      status: 'COMPLETED',
      repaymentRefunded: { $ne: true },
    };
    const [row] = await this.db.aggregate('loans', [
      {
        $match: {
          currency: { $in: ['VND', null] },
          disbursementStatus: 'COMPLETED',
        },
      },
      {
        $set: {
          __analyticsPrincipal: {
            $let: {
              vars: {
                gross: decimal('grossPrincipal'),
                amount: decimal('amount'),
              },
              in: { $ifNull: ['$$gross', '$$amount'] },
            },
          },
        },
      },
      {
        $lookup: {
          from: 'payments',
          localField: 'id',
          foreignField: 'loanId',
          pipeline: [
            ...financialPipeline(repaymentMatch, REPAYMENT_KEY, [
              'principalAmount',
            ]),
            { $set: { principalAmount: decimal('principalAmount') } },
            {
              $group: {
                _id: null,
                principal: { $sum: '$principalAmount' },
                missing: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          { $eq: ['$principalAmount', null] },
                          { $lt: ['$principalAmount', 0] },
                          '$__analyticsConflict',
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],
          as: '__analyticsRepaymentSummary',
        },
      },
      {
        $set: {
          __analyticsRecoveredPrincipal: {
            $ifNull: [
              { $arrayElemAt: ['$__analyticsRepaymentSummary.principal', 0] },
              0,
            ],
          },
          __analyticsRepaymentMissing: {
            $ifNull: [
              { $arrayElemAt: ['$__analyticsRepaymentSummary.missing', 0] },
              0,
            ],
          },
        },
      },
      {
        $group: {
          _id: null,
          loanCount: { $sum: 1 },
          disbursed: {
            $sum: { $ifNull: ['$__analyticsPrincipal', 0] },
          },
          disbursedMissing: {
            $sum: {
              $cond: [
                {
                  $or: [
                    { $eq: ['$__analyticsPrincipal', null] },
                    { $lte: ['$__analyticsPrincipal', 0] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          collectedPrincipal: { $sum: '$__analyticsRecoveredPrincipal' },
          repaymentMissing: { $sum: '$__analyticsRepaymentMissing' },
          overpaidLoans: {
            $sum: {
              $cond: [
                {
                  $gt: [
                    '$__analyticsRecoveredPrincipal',
                    '$__analyticsPrincipal',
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
        $project: {
          loanCount: 1,
          disbursed: 1,
          disbursedMissing: 1,
          collectedPrincipal: 1,
          repaymentMissing: 1,
          overpaidLoans: 1,
          outstandingPrincipal: {
            $subtract: ['$disbursed', '$collectedPrincipal'],
          },
        },
      },
    ]);
    return (
      row ?? {
        loanCount: 0,
        disbursed: '0',
        disbursedMissing: 0,
        collectedPrincipal: '0',
        repaymentMissing: 0,
        overpaidLoans: 0,
        outstandingPrincipal: '0',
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
    const row = await this.db.sum(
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
      const [primaryRow] = await this.db.aggregate('investments', [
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
}
