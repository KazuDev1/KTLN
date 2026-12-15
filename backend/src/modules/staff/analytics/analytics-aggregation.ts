import { Types } from 'mongoose';

export type Doc = Record<string, any>;

export const EVENT_KEY = {
  $ifNull: ['$idempotencyKey', { $ifNull: ['$id', '$_id'] }],
};

export const REPAYMENT_KEY = {
  $ifNull: ['$fineractRepaymentTransactionId', EVENT_KEY],
};

export const PAYOUT_KEY = {
  $ifNull: [
    '$providerTransactionId',
    { $ifNull: ['$financialMovementId', EVENT_KEY] },
  ],
};

export const decimal = (field: string) => ({
  $convert: { input: `$${field}`, to: 'decimal', onError: null, onNull: null },
});

/** Inspect every lifecycle record before period/status filtering: a later reversal
 * must invalidate an earlier completed retry, including outside the period. */
export const financialPipeline = (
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

export const text = (value: unknown): string | null => {
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint'
  )
    return String(value);
  if (value instanceof Types.Decimal128) return value.toString();
  return null;
};
