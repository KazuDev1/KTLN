type Doc = Record<string, any>;
export const SERVICING = { status: { $in: ['ACTIVE', 'OVERDUE'] } };
export const REVIEW = {
  $and: [
    {
      status: 'APPLICATION',
      applicationStep: { $in: ['RECEIVED', 'REVIEW'] },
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
        { status: 'APPLICATION', applicationStep: 'SIGNATURE' },
        {
          status: 'APPLICATION',
          applicationStep: 'RECEIVED',
          applicationSignatureStatus: { $ne: 'SIGNED' },
        },
      ],
    },
  ],
};
function issuePipeline(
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
          $literal: loanTarget ? 'ORIGINAL_LOAN_PRINCIPAL' : 'WORKFLOW_AMOUNT',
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

export function queuePipeline(): Doc[] {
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
  const pipeline = issuePipeline(...loans[0], '', true);
  for (const spec of loans.slice(1))
    pipeline.push({
      $unionWith: {
        coll: 'loans',
        pipeline: issuePipeline(...spec, '', true),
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
        pipeline: issuePipeline(match, kind, priority, date, href),
      },
    });
  return pipeline;
}
