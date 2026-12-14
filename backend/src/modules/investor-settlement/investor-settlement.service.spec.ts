import { createHash } from 'crypto';
import { splitPlatformFeeByInvestor } from './investor-settlement.service';
import { InvestorSettlementService } from './investor-settlement.service';

describe('splitPlatformFeeByInvestor', () => {
  it('splits the full fee equally by unique investor and assigns the rounding remainder deterministically', () => {
    expect(
      splitPlatformFeeByInvestor(1_000_000, [
        'investor-c',
        'investor-a',
        'investor-b',
      ]),
    ).toEqual([
      { investorId: 'investor-a', amount: 333_333 },
      { investorId: 'investor-b', amount: 333_333 },
      { investorId: 'investor-c', amount: 333_334 },
    ]);
  });

  it('counts a multi-position investor once and preserves the exact total', () => {
    const allocation = splitPlatformFeeByInvestor(1_200_000, [
      'investor-a',
      'investor-b',
      'investor-a',
    ]);
    expect(allocation).toEqual([
      { investorId: 'investor-a', amount: 600_000 },
      { investorId: 'investor-b', amount: 600_000 },
    ]);
    expect(allocation.reduce((sum, item) => sum + item.amount, 0)).toBe(
      1_200_000,
    );
  });

  it('returns no fee allocation when no fee is due', () => {
    expect(splitPlatformFeeByInvestor(0, ['investor-a'])).toEqual([
      { investorId: 'investor-a', amount: 0 },
    ]);
  });
});

function makeServiceHarness(
  voters: Array<{ investorId: string; decision: string }>,
  stale = false,
) {
  const rows = voters.map((voter) => ({
    id: `position-${voter.investorId}`,
    investorId: voter.investorId,
    status: 'ACTIVE',
    amount: '10.00',
  }));
  const ownershipSnapshot = rows.map((row) => ({
    investmentId: row.id,
    investorId: row.investorId,
    status: row.status,
    outstandingOwnershipCents:
      stale && row.investorId === voters[0]?.investorId ? '999' : '1000',
    snapshotAt: '2026-01-01T00:00:00.000Z',
  }));
  const request: any = {
    id: 'isr-test',
    loanId: 'loan-test',
    borrowerId: 'borrower-test',
    initiatorInvestorId: voters[0]?.investorId ?? 'investor-a',
    status: voters.length > 1 ? 'INVESTOR_VOTING' : 'WAITING_BORROWER',
    expiresAt: new Date(Date.now() + 60_000),
    ownershipSnapshot,
    voters: voters.map((voter) => ({ ...voter })),
    platformFeeAllocations: [],
    agreementEvidence: [],
    borrowerDecision: null,
    paymentId: null,
    save: jest.fn(async () => request),
    toJSON: () => ({
      id: request.id,
      status: request.status,
      quoteToken: null,
    }),
  };
  const notificationCalls: unknown[][] = [];
  const requests: any = {
    findOne: jest.fn(() => ({
      select: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(request) })),
    })),
    findOneAndUpdate: jest.fn((filter: any, update: any) => ({
      exec: jest.fn(async () => {
        const target = request.voters.find(
          (voter: any) =>
            voter.investorId === filter.voters?.$elemMatch?.investorId &&
            voter.decision === filter.voters?.$elemMatch?.decision,
        );
        if (request.status !== filter.status || !target) return null;
        target.decision = update.$set['voters.$.decision'];
        target.votedAt = update.$set['voters.$.votedAt'];
        target.securityMethod = update.$set['voters.$.securityMethod'];
        target.verificationReference =
          update.$set['voters.$.verificationReference'];
        target.termsHash = update.$set['voters.$.termsHash'];
        return request;
      }),
    })),
    updateOne: jest.fn((filter: any, update: any) => ({
      exec: jest.fn(async () => {
        if (
          typeof filter.status === 'string' &&
          request.status !== filter.status
        )
          return { modifiedCount: 0 };
        if (filter.status?.$nin?.includes(request.status))
          return { modifiedCount: 0 };
        if (update.$set?.status) request.status = update.$set.status;
        return { modifiedCount: 1 };
      }),
    })),
  };
  const loans: any = {
    updateOne: jest.fn(() => ({
      exec: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    })),
  };
  const investments: any = {
    find: jest.fn(() => ({
      sort: jest.fn(() => ({
        lean: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(rows) })),
      })),
    })),
  };
  const notifications: any = {
    createOnce: jest.fn(async (...args: unknown[]) => {
      notificationCalls.push(args);
    }),
  };
  const service = new InvestorSettlementService(
    requests,
    loans,
    investments,
    {} as any,
    {} as any,
    {} as any,
    { requestFullPayoff: jest.fn() } as any,
    {} as any,
    {} as any,
    {} as any,
    notifications,
  );
  return {
    service,
    request,
    requests,
    loans,
    notifications,
    notificationCalls,
  };
}

describe('InvestorSettlementService consent flow', () => {
  it('allows voting and borrower acceptance after the create cutoff while lifecycle and quote remain valid', async () => {
    const { service, request, notifications } = makeServiceHarness([
      { investorId: 'investor-a', decision: 'APPROVED' },
      { investorId: 'investor-b', decision: 'PENDING' },
    ]);
    request.timeWindowSnapshot = {
      requestCutoffAt: new Date(Date.now() - 1000).toISOString(),
      createdWithinAllowedWindow: true,
    };
    await service.vote('investor-b', request.id, 'APPROVE', 'otp-b');
    expect(request.status).toBe('WAITING_BORROWER');
    request.quoteToken = 'valid-token';
    request.quoteHash = createHash('sha256')
      .update(request.quoteToken)
      .digest('hex');
    request.quoteSnapshot = {
      quoteId: 'quote-test',
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    };
    (service as any).payments = {
      findOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(null) })),
    };
    const payoff = jest.fn().mockResolvedValue({
      success: true,
      allocationStatus: 'COMPLETED',
      paymentId: 'payment-test',
    });
    (service as any).paymentService = { requestFullPayoff: payoff };
    await service.borrowerDecision(
      'borrower-test',
      request.id,
      'ACCEPT',
      'otp',
      'quote-test',
      request.quoteToken,
    );
    expect(payoff).toHaveBeenCalledTimes(1);
    expect(request.status).toBe('COMPLETED');
    expect(
      notifications.createOnce.mock.calls.some(
        (call: any[]) =>
          call[1] === 'borrower-test' &&
          call[4] === 'INVESTOR_SETTLEMENT_COMPLETED' &&
          call[5]?.settlementRequestId === request.id &&
          call[5]?.loanId === request.loanId &&
          call[5]?.type === 'INVESTOR_SETTLEMENT_COMPLETED' &&
          call[5]?.targetRole === 'BORROWER',
      ),
    ).toBe(true);
  });

  it('rejects create at the boundary even if preview was eligible, including time spent getting the quote', async () => {
    jest.useFakeTimers();
    const start = new Date('2026-01-01T00:00:00Z');
    const end = new Date('2027-01-01T00:00:00Z');
    const cutoff = (start.getTime() + end.getTime()) / 2;
    const loan = {
      id: 'loan-test',
      borrowerId: 'borrower-test',
      status: 'ACTIVE',
      actualDisbursementDate: start,
      originalTermSnapshot: {
        actualDisbursementAt: start.toISOString(),
        originalMaturityAt: end.toISOString(),
      },
    };
    const { service } = makeServiceHarness([
      { investorId: 'investor-a', decision: 'APPROVED' },
    ]);
    const query = (value: any) => ({
      exec: jest.fn().mockResolvedValue(value),
      lean: () => query(value),
    });
    const claim = jest.fn();
    (service as any).loans = {
      findOne: () => query(loan),
      findOneAndUpdate: claim,
    };
    (service as any).investments.findOne = () =>
      query({ id: 'position-investor-a', loanId: loan.id });
    (service as any).requests.findOne = () => query(null);
    const quote = jest.fn().mockImplementation(async () => ({
      outstandingPrincipal: 10,
      totalPayoffAmount: 10,
    }));
    (service as any).paymentService = { getInvestorRequestPayoffQuote: quote };
    try {
      jest.setSystemTime(cutoff - 1);
      expect(
        (await service.investorPreview('investor-a', 'position-investor-a'))
          .canCreateRequest,
      ).toBe(true);
      jest.setSystemTime(cutoff);
      await expect(
        service.createRequest('investor-a', 'position-investor-a', 'otp'),
      ).rejects.toMatchObject({
        response: { reasonCode: 'INVESTOR_SETTLEMENT_CREATE_WINDOW_EXPIRED' },
      });
      jest.setSystemTime(cutoff - 1);
      quote.mockImplementation(async () => {
        jest.setSystemTime(cutoff);
        return { outstandingPrincipal: 10, totalPayoffAmount: 10 };
      });
      await expect(
        service.createRequest('investor-a', 'position-investor-a', 'otp'),
      ).rejects.toMatchObject({
        response: { reasonCode: 'INVESTOR_SETTLEMENT_CREATE_WINDOW_EXPIRED' },
      });
      expect(claim).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
  it('lets a borrower reject without starting a payment or charging investors', async () => {
    const { service, request, loans, notifications } = makeServiceHarness([
      { investorId: 'investor-a', decision: 'APPROVED' },
    ]);

    await service.borrowerDecision(
      'borrower-test',
      'isr-test',
      'REJECT',
      'otp-ref',
    );

    expect(request.status).toBe('BORROWER_REJECTED');
    expect(request.borrowerDecision.decision).toBe('REJECTED');
    expect(request.save).toHaveBeenCalledTimes(1);
    expect(loans.updateOne).toHaveBeenCalledTimes(1);
    expect(notifications.createOnce).toHaveBeenCalledTimes(1);
  });

  it('requires every current investor to approve and stops when any investor rejects', async () => {
    const { service, request, notifications } = makeServiceHarness([
      { investorId: 'investor-a', decision: 'APPROVED' },
      { investorId: 'investor-b', decision: 'PENDING' },
      { investorId: 'investor-c', decision: 'PENDING' },
    ]);

    await service.vote('investor-b', 'isr-test', 'APPROVE', 'otp-b');
    expect(request.status).toBe('INVESTOR_VOTING');
    await service.vote('investor-c', 'isr-test', 'REJECT', 'otp-c');

    expect(request.status).toBe('REJECTED_BY_INVESTORS');
    expect(
      notifications.createOnce.mock.calls.some(
        (call: unknown[]) =>
          call[4] === 'INVESTOR_SETTLEMENT_BORROWER_PROPOSAL',
      ),
    ).toBe(false);
  });

  it('sends the proposal to the borrower only after unanimous approval and makes same-vote retries idempotent', async () => {
    const { service, request, notifications, requests } = makeServiceHarness([
      { investorId: 'investor-a', decision: 'APPROVED' },
      { investorId: 'investor-b', decision: 'PENDING' },
    ]);

    await service.vote('investor-b', 'isr-test', 'APPROVE', 'otp-b');
    expect(request.status).toBe('WAITING_BORROWER');
    const updateCallsAfterFirstVote =
      requests.findOneAndUpdate.mock.calls.length;
    await service.vote('investor-b', 'isr-test', 'APPROVE', 'otp-retry');

    expect(requests.findOneAndUpdate).toHaveBeenCalledTimes(
      updateCallsAfterFirstVote,
    );
    expect(
      notifications.createOnce.mock.calls.some(
        (call: unknown[]) =>
          call[4] === 'INVESTOR_SETTLEMENT_BORROWER_PROPOSAL',
      ),
    ).toBe(true);
  });

  it('invalidates a vote when current ownership differs from the frozen snapshot', async () => {
    const { service, request } = makeServiceHarness(
      [
        { investorId: 'investor-a', decision: 'APPROVED' },
        { investorId: 'investor-b', decision: 'PENDING' },
      ],
      true,
    );

    await expect(
      service.vote('investor-b', 'isr-test', 'APPROVE', 'otp-b'),
    ).rejects.toThrow('ownership changed');
    expect(request.status).toBe('STALE_REQUIRES_REVIEW');
  });
});

describe('InvestorSettlementService borrower and investor detail authorization', () => {
  const ownershipSnapshot = [
    {
      investmentId: 'position-a',
      investorId: 'investor-a',
      status: 'ACTIVE',
      outstandingOwnershipCents: '1000',
    },
  ];
  const makeDetailService = (status: string, borrowerId = 'borrower-test') => {
    const request: any = {
      id: 'isr-detail',
      loanId: 'loan-detail',
      borrowerId,
      initiatorInvestorId: 'investor-a',
      status,
      expiresAt: new Date(Date.now() + 60000),
      ownershipSnapshot,
      voters: [{ investorId: 'investor-a', decision: 'APPROVED' }],
      platformFeeAllocations: [],
      agreementEvidence: [],
      previewSnapshot: { outstandingPrincipal: 1000 },
      quoteSnapshot: null,
      save: jest.fn(async () => request),
      toJSON: () => ({
        id: request.id,
        loanId: request.loanId,
        borrowerId: request.borrowerId,
        status: request.status,
        quoteSnapshot: request.quoteSnapshot,
      }),
    };
    const requests: any = {
      findOne: jest.fn((filter: any) => {
        const investorId =
          filter.$or?.[0]?.initiatorInvestorId ??
          filter.$or?.[1]?.['voters.investorId'];
        const authorizedInvestor =
          investorId &&
          (investorId === request.initiatorInvestorId ||
            request.voters.some(
              (voter: any) => voter.investorId === investorId,
            ));
        const found =
          !filter.borrowerId && !filter.$or
            ? request
            : filter.borrowerId === borrowerId || authorizedInvestor
              ? request
              : null;
        const query: any = {
          exec: jest.fn().mockResolvedValue(found),
          select: () => query,
        };
        return query;
      }),
    };
    const query = (value: any) => ({
      exec: jest.fn().mockResolvedValue(value),
    });
    const investments: any = {
      find: () => ({
        sort: () => ({
          lean: () =>
            query([
              {
                id: 'position-a',
                investorId: 'investor-a',
                status: 'ACTIVE',
                amount: '10.00',
              },
            ]),
        }),
      }),
    };
    const quote = {
      quoteId: 'quote-detail',
      quoteToken: 'signed-detail-token',
      calculatedAt: new Date().toISOString(),
      validUntil: new Date(Date.now() + 60000).toISOString(),
      transactionDate: '2026-10-05',
      currency: 'VND',
      outstandingPrincipal: 1000,
      normalInterest: 100,
      accruedInterest: 100,
      overduePrincipalInterest: 0,
      lateInterestOnUnpaidInterest: 0,
      overdueInterest: 0,
      lateFees: 0,
      otherFees: 0,
      totalPayoffAmount: 1100,
      providerPayoffAmount: 1100,
    };
    const loans: any = {
      findOne: () => ({
        select: () => ({
          lean: () => ({ exec: jest.fn().mockResolvedValue({ borrowerId }) }),
        }),
      }),
    };
    const service = new InvestorSettlementService(
      requests,
      loans,
      investments,
      {} as any,
      {} as any,
      {} as any,
      { getInvestorRequestPayoffQuote: jest.fn(async () => quote) } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    return { service, request, requests };
  };

  it.each([
    'WAITING_BORROWER',
    'BORROWER_ACCEPTED',
    'SETTLING',
    'COMPLETED',
    'BORROWER_REJECTED',
    'EXPIRED',
  ])('allows the owning borrower to read %s history', async (status) => {
    const { service } = makeDetailService(status);
    await expect(
      service.borrowerDetail('borrower-test', 'isr-detail'),
    ).resolves.toMatchObject({ id: 'isr-detail', status });
  });

  it('forbids a borrower from another loan from reading settlement details', async () => {
    const { service } = makeDetailService('COMPLETED');
    await expect(
      service.borrowerDetail('borrower-other', 'isr-detail'),
    ).rejects.toThrow('not authorized');
  });

  it('allows an investor participant and forbids an unrelated investor', async () => {
    const { service } = makeDetailService('COMPLETED');
    await expect(
      service.investorDetail('investor-a', 'isr-detail'),
    ).resolves.toMatchObject({ id: 'isr-detail' });
    await expect(
      service.investorDetail('investor-other', 'isr-detail'),
    ).rejects.toThrow('not authorized');
  });
});

describe('InvestorSettlementService platform fee settlement', () => {
  it('collects the equal investor shares and refunds the original borrower fee exactly once', async () => {
    const requestId = 'isr-fee-test';
    const quoteToken = 'signed-quote-token';
    const allocations = [
      { investorId: 'investor-a', amount: 50 },
      { investorId: 'investor-b', amount: 50 },
    ];
    const feePlanHash = createHash('sha256').update(quoteToken).digest('hex');
    const feeMovements = allocations.map((item) => ({
      ...item,
      status: 'PENDING',
      idempotencyKey: `INVESTOR_REQUEST:${requestId}:PLATFORM_FEE:${item.investorId}`,
      movementId: null,
    }));
    const request: any = {
      id: requestId,
      loanId: 'loan-fee-test',
      borrowerId: 'borrower-fee-test',
      status: 'SETTLING',
      settlementInitiator: 'INVESTOR_REQUEST',
      platformFeeTotal: 100,
      platformFeeAllocations: feeMovements,
      quoteToken,
      quoteHash: feePlanHash,
      quoteSnapshot: {
        quoteId: 'quote-fee-test',
        investorPlatformFeeTotal: 100,
        investorPlatformFeeAllocations: allocations,
      },
      ownershipSnapshot: [
        {
          investmentId: 'position-a',
          investorId: 'investor-a',
          status: 'ACTIVE',
          outstandingOwnershipCents: '1000',
        },
        {
          investmentId: 'position-b',
          investorId: 'investor-b',
          status: 'ACTIVE',
          outstandingOwnershipCents: '1000',
        },
      ],
      borrowerDecision: null,
      save: jest.fn(async () => request),
    };
    const payment = {
      loanId: request.loanId,
      payoffQuoteId: 'quote-fee-test',
      payoffSnapshot: {
        settlementInitiator: 'INVESTOR_REQUEST',
        settlementRequestId: requestId,
        investorPlatformFeeAllocations: allocations,
      },
    };
    const ledger = {
      feeAmount: 100,
      idempotencyKey: 'PLATFORM_FEE:loan-fee-test',
      platformAccountId: 'platform-account',
      borrowerMovementIdempotencyKey: 'DISBURSEMENT:loan-fee-test:BORROWER',
      status: 'POSTED',
    };
    const storedMovements = new Map<string, any>([
      [
        'DISBURSEMENT:loan-fee-test:BORROWER',
        {
          id: 'original-disbursement',
          amount: 900,
          status: 'COMPLETED',
          type: 'BORROWER_DISBURSEMENT',
          toUserId: 'borrower-fee-test',
        },
      ],
      [
        'PLATFORM_FEE:loan-fee-test',
        {
          id: 'original-platform-fee',
          amount: 100,
          status: 'COMPLETED',
          type: 'PLATFORM_FEE_COLLECTION',
          fromSavingsAccountId: 'settlement-account',
          toSavingsAccountId: 'platform-account',
        },
      ],
    ]);
    const executedKeys: string[] = [];
    let failInvestorBOnce = true;
    let loseRefundResponseOnce = true;
    const movements: any = {
      get: jest.fn(async (key: string) => storedMovements.get(key) ?? null),
      createPending: jest.fn(async (input: any) => {
        const movement = {
          ...input,
          id: `movement-${input.idempotencyKey}`,
          status: 'PENDING',
        };
        storedMovements.set(input.idempotencyKey, movement);
        return movement;
      }),
      execute: jest.fn(async (key: string) => {
        executedKeys.push(key);
        const movement = storedMovements.get(key);
        if (key.endsWith(':PLATFORM_FEE:investor-b') && failInvestorBOnce) {
          failInvestorBOnce = false;
          movement.status = 'FAILED';
          throw new Error('simulated investor fee transfer failure');
        }
        movement.status = 'COMPLETED';
        movement.completedAt = new Date();
        if (
          key.endsWith(':BORROWER_PLATFORM_FEE_REFUND') &&
          loseRefundResponseOnce
        ) {
          loseRefundResponseOnce = false;
          throw new Error(
            'simulated lost refund response after provider completion',
          );
        }
        return { completed: true, movement };
      }),
    };
    const rows = [
      {
        id: 'position-a',
        investorId: 'investor-a',
        status: 'ACTIVE',
        amount: '10.00',
      },
      {
        id: 'position-b',
        investorId: 'investor-b',
        status: 'ACTIVE',
        amount: '10.00',
      },
    ];
    const query = (value: unknown) => ({
      exec: jest.fn().mockResolvedValue(value),
    });
    const service = new InvestorSettlementService(
      {
        findOne: jest.fn(() => ({ select: jest.fn(() => query(request)) })),
      } as any,
      {
        findOne: jest.fn(() =>
          query({
            id: request.loanId,
            borrowerId: request.borrowerId,
            amount: 1000,
            acceptedPlatformFee: 100,
            currency: 'VND',
          }),
        ),
      } as any,
      {
        find: jest.fn(() => ({
          sort: jest.fn(() => ({ lean: jest.fn(() => query(rows)) })),
        })),
      } as any,
      { findOne: jest.fn(() => query(ledger)) } as any,
      {} as any,
      { findOne: jest.fn(() => query(payment)) } as any,
      {} as any,
      {
        listAccounts: jest.fn(async (userId: string) => ({
          accounts: [
            {
              id: `account-${userId}`,
              isDefault: true,
              status: 'ACTIVE',
              currency: 'VND',
            },
          ],
        })),
      } as any,
      {
        getSettlementSavingsAccountId: jest.fn(() => 'settlement-account'),
      } as any,
      movements,
      {} as any,
    );

    await expect(
      (service as any).settleInvestorPlatformFee(requestId),
    ).rejects.toThrow('simulated investor fee transfer failure');
    await expect(
      (service as any).settleInvestorPlatformFee(requestId),
    ).rejects.toThrow('simulated lost refund response');
    await (service as any).settleInvestorPlatformFee(requestId);

    expect(executedKeys).toEqual([
      'INVESTOR_REQUEST:isr-fee-test:PLATFORM_FEE:investor-a',
      'INVESTOR_REQUEST:isr-fee-test:PLATFORM_FEE:investor-b',
      'INVESTOR_REQUEST:isr-fee-test:PLATFORM_FEE:investor-b',
      'INVESTOR_REQUEST:isr-fee-test:BORROWER_PLATFORM_FEE_REFUND',
    ]);
    expect(
      request.platformFeeAllocations.map((item: any) => item.status),
    ).toEqual(['COMPLETED', 'COMPLETED']);
    expect(storedMovements.get('PLATFORM_FEE:loan-fee-test').status).toBe(
      'COMPLETED',
    );
    expect(
      storedMovements.get(
        'INVESTOR_REQUEST:isr-fee-test:BORROWER_PLATFORM_FEE_REFUND',
      ),
    ).toMatchObject({
      amount: 100,
      fromSavingsAccountId: 'platform-account',
      toUserId: 'borrower-fee-test',
      type: 'INVESTOR_REQUEST_PLATFORM_FEE_BORROWER_REFUND',
      status: 'COMPLETED',
    });
    expect(request.borrowerDecision.platformFeeRefundStatus).toBe('COMPLETED');
  });
});
