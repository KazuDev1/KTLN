import {
  BlockchainGatewayAuthorizationError,
  BlockchainEvidenceIntegrityError,
  BlockchainService,
  canonicalSerialize,
  resolveWorkflowSubjectId,
  sha256Canonical,
  type LoanApplicationEvidence,
} from './blockchain.service';

const input = {
  loanId: 'loan-uuid',
  borrowerRef: 'a'.repeat(64),
  principalAmount: '10000000',
  currency: 'VND',
  termMonths: 12,
  applicationHash: 'b'.repeat(64),
  submittedAt: '2026-08-13T00:00:00.000Z',
};
const TEST_GATEWAY_TOKEN = 'test-backend-gateway-token-0123456789abcdef';

function evidence(
  overrides: Partial<LoanApplicationEvidence> = {},
): LoanApplicationEvidence {
  return {
    docType: 'loanApplicationEvidence',
    eventType: 'LOAN_APPLICATION_SUBMITTED',
    loanId: input.loanId,
    borrowerRef: input.borrowerRef,
    principalAmount: input.principalAmount,
    currency: input.currency,
    termMonths: input.termMonths,
    applicationHash: input.applicationHash,
    submittedAt: input.submittedAt,
    recordedAt: '2026-08-13T00:00:01.000Z',
    txId: 'A'.repeat(64),
    ...overrides,
  };
}

function gatewayResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(body),
  } as unknown as Response;
}

describe('BlockchainService', () => {
  const originalEnabled = process.env.BLOCKCHAIN_ENABLED;
  const originalGateway = process.env.BLOCKCHAIN_GATEWAY_URL;
  const originalGatewayToken = process.env.BLOCKCHAIN_GATEWAY_AUTH_TOKEN;

  beforeEach(() => {
    process.env.BLOCKCHAIN_ENABLED = 'true';
    process.env.BLOCKCHAIN_GATEWAY_URL = 'http://localhost:8088';
    process.env.BLOCKCHAIN_GATEWAY_AUTH_TOKEN = TEST_GATEWAY_TOKEN;
  });

  it('does not probe the gateway when disabled or invent ledger statistics', async () => {
    process.env.BLOCKCHAIN_ENABLED = 'false';
    const fetchSpy = jest.spyOn(global, 'fetch');
    const result = await new BlockchainService().explorerOverview();
    expect(result.connection).toBe('DISABLED');
    expect(result.transactionCount).toBeNull();
    expect(result.ledgerHeight).toBeNull();
    expect(result.channel).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reports gateway health separately from ledger health and caches the observation', async () => {
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(gatewayResponse({ status: 'ok' }));
    const service = new BlockchainService();
    const first = await service.explorerOverview();
    const second = await service.explorerOverview();
    expect(first.connection).toBe('GATEWAY_REACHABLE');
    expect(first.ledgerConnection).toBe('NOT_CHECKED');
    expect(first.observedAt).toBe(second.observedAt);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][1]?.method).toBeUndefined();
    expect(JSON.stringify(first)).not.toContain(TEST_GATEWAY_TOKEN);
  });

  it('sanitizes gateway health failures', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('private connection details'));
    const result = await new BlockchainService().explorerOverview();
    expect(result.connection).toBe('UNAVAILABLE');
    expect(JSON.stringify(result)).not.toContain('private');
  });

  afterEach(() => {
    if (originalEnabled === undefined) delete process.env.BLOCKCHAIN_ENABLED;
    else process.env.BLOCKCHAIN_ENABLED = originalEnabled;
    if (originalGateway === undefined)
      delete process.env.BLOCKCHAIN_GATEWAY_URL;
    else process.env.BLOCKCHAIN_GATEWAY_URL = originalGateway;
    if (originalGatewayToken === undefined)
      delete process.env.BLOCKCHAIN_GATEWAY_AUTH_TOKEN;
    else process.env.BLOCKCHAIN_GATEWAY_AUTH_TOKEN = originalGatewayToken;
    jest.restoreAllMocks();
  });

  it('serializes nested application snapshots independently of property order', () => {
    const sameInAnotherOrder = {
      preview: { totals: [1, { interest: 2, principal: 3 }] },
      termMonths: 12,
      principalAmount: 10_000_000,
      loanId: 'loan-uuid',
    };
    const originalOrder = {
      loanId: 'loan-uuid',
      principalAmount: 10_000_000,
      termMonths: 12,
      preview: { totals: [1, { principal: 3, interest: 2 }] },
    };

    expect(canonicalSerialize(sameInAnotherOrder)).toBe(
      canonicalSerialize(originalOrder),
    );
    expect(sha256Canonical(sameInAnotherOrder)).toBe(
      sha256Canonical(originalOrder),
    );
    expect(
      sha256Canonical({ ...originalOrder, principalAmount: 10_000_001 }),
    ).not.toBe(sha256Canonical(originalOrder));
    expect(sha256Canonical({ ...originalOrder, termMonths: 18 })).not.toBe(
      sha256Canonical(originalOrder),
    );
  });

  it('does not make a network call when integration is disabled', async () => {
    process.env.BLOCKCHAIN_ENABLED = 'false';
    const fetchSpy = jest.spyOn(global, 'fetch');

    await expect(
      new BlockchainService().recordLoanApplicationSubmitted(input),
    ).resolves.toEqual({
      status: 'SKIPPED',
      eventId: 'LOAN_SUBMITTED:loan-uuid',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('commits, then queries and verifies the Fabric evidence', async () => {
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(gatewayResponse(null))
      .mockResolvedValueOnce(
        gatewayResponse({
          transactionId: 'A'.repeat(64),
          blockNumber: '8',
          result: { recordedAt: '2026-08-13T00:00:01.000Z' },
        }),
      )
      .mockResolvedValueOnce(gatewayResponse(evidence()));

    await expect(
      new BlockchainService().recordLoanApplicationSubmitted(input),
    ).resolves.toMatchObject({
      status: 'CONFIRMED',
      eventId: 'LOAN_SUBMITTED:loan-uuid',
      transactionId: 'A'.repeat(64),
      blockNumber: '8',
      recordedAt: '2026-08-13T00:00:01.000Z',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(fetchSpy.mock.calls[0][1]?.method).toBeUndefined();
    expect(fetchSpy.mock.calls[1][1]?.method).toBe('POST');
    expect(fetchSpy.mock.calls[0][1]?.redirect).toBe('error');
    expect(
      new Headers(fetchSpy.mock.calls[0][1]?.headers).get('authorization'),
    ).toBe(`Bearer ${TEST_GATEWAY_TOKEN}`);
    expect(
      new Headers(fetchSpy.mock.calls[1][1]?.headers).get('authorization'),
    ).toBe(`Bearer ${TEST_GATEWAY_TOKEN}`);
  });

  it('reuses and verifies existing evidence without submitting again', async () => {
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(gatewayResponse(evidence()));

    await expect(
      new BlockchainService().recordLoanApplicationSubmitted(input),
    ).resolves.toMatchObject({
      status: 'CONFIRMED',
      transactionId: 'A'.repeat(64),
      idempotentReplay: true,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('raises an integrity conflict and never overwrites mismatched evidence', async () => {
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        gatewayResponse(evidence({ applicationHash: 'c'.repeat(64) })),
      );

    await expect(
      new BlockchainService().recordLoanApplicationSubmitted(input),
    ).rejects.toBeInstanceOf(BlockchainEvidenceIntegrityError);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('reconciles a committed transaction when the write response is lost', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(gatewayResponse(null))
      .mockRejectedValueOnce(new Error('connection reset after commit'))
      .mockResolvedValueOnce(gatewayResponse(evidence()));

    await expect(
      new BlockchainService().recordLoanApplicationSubmitted(input),
    ).resolves.toMatchObject({
      status: 'CONFIRMED',
      transactionId: 'A'.repeat(64),
      idempotentReplay: true,
    });
  });

  it('reconciles an MVCC conflict to the evidence committed by the other attempt', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(gatewayResponse(null))
      .mockResolvedValueOnce(
        gatewayResponse({ error: 'MVCC_READ_CONFLICT' }, 500),
      )
      .mockResolvedValueOnce(gatewayResponse(evidence()));

    await expect(
      new BlockchainService().recordLoanApplicationSubmitted(input),
    ).resolves.toMatchObject({
      status: 'CONFIRMED',
      transactionId: 'A'.repeat(64),
      idempotentReplay: true,
    });
  });

  it('reconciles concurrent attempts to one canonical Fabric evidence', async () => {
    let stored: LoanApplicationEvidence | null = null;
    let submissions = 0;
    jest.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
      if (init?.method === 'POST') {
        submissions += 1;
        stored ??= evidence();
        return gatewayResponse({
          transactionId: stored.txId,
          blockNumber: '9',
          result: stored,
        });
      }
      return gatewayResponse(stored);
    });

    const service = new BlockchainService();
    const [first, second] = await Promise.all([
      service.recordLoanApplicationSubmitted(input),
      service.recordLoanApplicationSubmitted(input),
    ]);

    expect(submissions).toBeGreaterThanOrEqual(1);
    expect(submissions).toBeLessThanOrEqual(2);
    expect(stored).toEqual(evidence());
    expect(first.status).toBe('CONFIRMED');
    expect(second.status).toBe('CONFIRMED');
  });

  it('surfaces a gateway failure only after a recovery query finds no evidence', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(gatewayResponse(null))
      .mockResolvedValueOnce(gatewayResponse({ error: 'UNAVAILABLE' }, 503))
      .mockResolvedValueOnce(gatewayResponse(null));

    await expect(
      new BlockchainService().recordLoanApplicationSubmitted(input),
    ).rejects.toThrow('BLOCKCHAIN_GATEWAY_503');
  });

  it('fails closed without making a request when the service token is missing', async () => {
    delete process.env.BLOCKCHAIN_GATEWAY_AUTH_TOKEN;
    const fetchSpy = jest.spyOn(global, 'fetch');

    await expect(
      new BlockchainService().recordLoanApplicationSubmitted(input),
    ).rejects.toThrow('BLOCKCHAIN_GATEWAY_AUTH_NOT_CONFIGURED');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([401, 403] as const)(
    'surfaces Gateway authorization status %s without retrying or confirming evidence',
    async (status) => {
      const fetchSpy = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(
          gatewayResponse({ error: TEST_GATEWAY_TOKEN }, status),
        );
      let capturedError: unknown;
      try {
        await new BlockchainService().recordLoanApplicationSubmitted(input);
      } catch (error) {
        capturedError = error;
      }
      expect(capturedError).toBeInstanceOf(BlockchainGatewayAuthorizationError);
      expect((capturedError as Error).message).toBe(
        `BLOCKCHAIN_GATEWAY_${status}:${status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN'}`,
      );
      expect((capturedError as Error).message).not.toContain(
        TEST_GATEWAY_TOKEN,
      );
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    },
  );

  describe('workflow actor/subject mapping, pagination, and durable outbox', () => {
    function createOutboxMock() {
      const store = new Map<string, any>();
      return {
        store,
        updateOne: jest.fn((filter: any, update: any) => ({
          exec: async () => {
            const existing = store.get(filter.eventId) ?? {};
            const next = {
              ...existing,
              ...(update.$setOnInsert ?? {}),
              ...(update.$set ?? {}),
            };
            store.set(filter.eventId, next);
            return { acknowledged: true };
          },
        })),
        findOneAndUpdate: jest.fn((filter: any, update: any) => ({
          lean: () => ({
            exec: async () => {
              for (const row of store.values()) {
                if (
                  filter.status.$in.includes(row.status) &&
                  (!row.nextAttemptAt || row.nextAttemptAt <= new Date())
                ) {
                  const updated = { ...row, ...(update.$set ?? {}) };
                  store.set(row.eventId, updated);
                  return updated;
                }
              }
              return null;
            },
          }),
        })),
        aggregate: jest.fn((pipeline: any[]) => ({
          exec: async () => {
            const match = pipeline[0]?.$match ?? {};
            const counts = new Map<string, number>();
            for (const row of store.values()) {
              const matches = Object.entries(match).every(
                ([k, v]) => row[k] === v,
              );
              if (matches)
                counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
            }
            return [...counts.entries()].map(([_id, count]) => ({
              _id,
              count,
            }));
          },
        })),
      };
    }

    it('enforces explicit subjectId for ADMIN/SYSTEM and cross-party actions while allowing self-subject fallback only for borrower/investor', () => {
      expect(
        resolveWorkflowSubjectId({
          eventType: 'LOAN_DRAFT_CREATED',
          actorRole: 'BORROWER',
          actorId: 'usr-brw-1',
        }),
      ).toBe('usr-brw-1');

      expect(
        resolveWorkflowSubjectId({
          eventType: 'CONTRACT_SIGNED',
          actorRole: 'INVESTOR',
          actorId: 'usr-inv-1',
        }),
      ).toBe('usr-inv-1');

      expect(
        resolveWorkflowSubjectId({
          eventType: 'LOAN_STATUS_CHANGED',
          actorRole: 'ADMIN',
          actorId: 'usr-admin-1',
          subjectId: 'usr-brw-1',
        }),
      ).toBe('usr-brw-1');

      expect(() =>
        resolveWorkflowSubjectId({
          eventType: 'LOAN_STATUS_CHANGED',
          actorRole: 'ADMIN',
          actorId: 'usr-admin-1',
        }),
      ).toThrow('WORKFLOW_SUBJECT_REQUIRED');

      expect(() =>
        resolveWorkflowSubjectId({
          eventType: 'LOAN_DISBURSED',
          actorRole: 'SYSTEM',
          actorId: 'SYSTEM',
          subjectId: 'SYSTEM',
        }),
      ).toThrow('WORKFLOW_SUBJECT_REQUIRED');

      expect(() =>
        resolveWorkflowSubjectId({
          eventType: 'INVESTMENT_COMMITTED',
          actorRole: 'INVESTOR',
          actorId: 'usr-inv-1',
        }),
      ).toThrow('WORKFLOW_SUBJECT_REQUIRED');
    });

    it('persists durable outbox entries, schedules exponential retry on outage, prevents duplicate events, and recovers after restart', async () => {
      const outbox = createOutboxMock();
      const service = new BlockchainService(outbox as any);
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(gatewayResponse({ error: 'UNAVAILABLE' }, 503))
        .mockResolvedValueOnce(gatewayResponse([]));

      const failedAttempt = await service.recordWorkflowEvent({
        aggregateType: 'LOAN',
        aggregateId: 'loan-outbox-1',
        eventType: 'LOAN_STATUS_CHANGED',
        actorRole: 'ADMIN',
        actorId: 'staff-1',
        subjectId: 'brw-1',
        idempotencyKey: 'status:APPROVED',
        details: { fromStatus: 'SUBMITTED', toStatus: 'APPROVED' },
        occurredAt: '2026-09-10T00:00:00.000Z',
      });

      expect(failedAttempt.status).toBe('RETRYING');
      const saved = outbox.store.get(failedAttempt.eventId);
      expect(saved.status).toBe('RETRYING');
      expect(saved.attempts).toBe(1);
      expect(saved.subjectId).toBe('brw-1');
      // Force due for immediate worker replay
      saved.nextAttemptAt = new Date(Date.now() - 1000);

      jest.spyOn(global, 'fetch').mockResolvedValueOnce(
        gatewayResponse(
          {
            transactionId: 'a'.repeat(64),
            blockNumber: '12',
            result: { recordedAt: '2026-09-10T00:01:00.000Z' },
          },
          201,
        ),
      );

      const processed = await service.processPendingOutboxBatch(10);
      expect(processed).toBe(1);
      expect(outbox.store.get(failedAttempt.eventId).status).toBe('CONFIRMED');
      expect(outbox.store.get(failedAttempt.eventId).transactionId).toBe(
        'a'.repeat(64),
      );

      const summary = await service.getOutboxSummaryForCustomer(
        'brw-1',
        'BORROWER',
      );
      expect(summary).toEqual({
        pending: 0,
        retrying: 0,
        failed: 0,
        confirmed: 1,
      });
    });

    it('marks non-retryable 400 validation errors as FAILED immediately and recovers timed-out commits via ledger reconciliation', async () => {
      const outbox = createOutboxMock();
      const service = new BlockchainService(outbox as any);
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(
          gatewayResponse({ error: 'INVALID_FIELD' }, 400),
        );

      const invalidRes = await service.recordWorkflowEvent({
        aggregateType: 'LOAN',
        aggregateId: 'loan-bad-1',
        eventType: 'LOAN_DRAFT_CREATED',
        actorRole: 'BORROWER',
        actorId: 'brw-1',
        subjectId: 'brw-1',
        idempotencyKey: 'bad',
        details: {
          amount: '100',
          currency: 'VND',
          termMonths: '12',
          annualInterestRate: '12',
        },
      });
      expect(invalidRes.status).toBe('FAILED');
      expect(outbox.store.get(invalidRes.eventId).nextAttemptAt).toBeNull();

      const expectedEventId = sha256Canonical({
        aggregateId: 'loan-timeout-1',
        aggregateType: 'LOAN',
        eventType: 'LOAN_DRAFT_CREATED',
        idempotencyKey: 'timeout',
      });
      jest
        .spyOn(global, 'fetch')
        .mockRejectedValueOnce(
          Object.assign(new Error('aborted'), { name: 'AbortError' }),
        )
        .mockResolvedValueOnce(
          gatewayResponse([
            {
              eventId: expectedEventId,
              txId: 'c'.repeat(64),
              recordedAt: '2026-09-10T00:02:00.000Z',
            },
          ]),
        );

      const recovered = await service.recordWorkflowEvent({
        aggregateType: 'LOAN',
        aggregateId: 'loan-timeout-1',
        eventType: 'LOAN_DRAFT_CREATED',
        actorRole: 'BORROWER',
        actorId: 'brw-1',
        idempotencyKey: 'timeout',
        details: {
          amount: '100',
          currency: 'VND',
          termMonths: '12',
          annualInterestRate: '12',
        },
      });
      expect(recovered.status).toBe('CONFIRMED');
      expect(recovered.transactionId).toBe('c'.repeat(64));
    });

    it('rejects unconfirmed gateway responses missing transactionId or blockNumber and forwards pagination queries', async () => {
      const outbox = createOutboxMock();
      const service = new BlockchainService(outbox as any);
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(gatewayResponse({ result: { ok: true } }, 201))
        .mockResolvedValueOnce(gatewayResponse([]));

      const unconfirmed = await service.recordWorkflowEvent({
        aggregateType: 'LOAN',
        aggregateId: 'loan-no-tx',
        eventType: 'LOAN_DRAFT_CREATED',
        actorRole: 'BORROWER',
        actorId: 'brw-1',
        idempotencyKey: 'no-tx',
        details: {
          amount: '100',
          currency: 'VND',
          termMonths: '12',
          annualInterestRate: '12',
        },
      });
      expect(unconfirmed.status).toBe('RETRYING');
      expect(unconfirmed.errorCode).toBe('BLOCKCHAIN_UNCONFIRMED_COMMIT');

      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValueOnce(
        gatewayResponse({
          items: [{ eventId: 'e'.repeat(64), subjectRef: 'f'.repeat(64) }],
          nextBookmark: 'bm-next',
          pageSize: 25,
          hasMore: true,
          fetchedCount: 1,
        }),
      );
      const page = await service.getWorkflowEventsBySubjectPaginated(
        'brw-1',
        25,
        'bm-1',
      );
      expect(page.hasMore).toBe(true);
      expect(page.nextBookmark).toBe('bm-next');
      expect(String(fetchSpy.mock.calls.at(-1)?.[0])).toContain(
        'pageSize=25&bookmark=bm-1',
      );

      // Falls back to legacy non-paginated chaincode read on upstream 502 (pre-upgrade 1.2)
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(
          gatewayResponse({ error: 'GATEWAY_UPSTREAM_ERROR' }, 502),
        )
        .mockResolvedValueOnce(gatewayResponse([{ eventId: 'd'.repeat(64) }]));
      const fallback = await service.getWorkflowEventsBySubjectPaginated(
        'brw-1',
        25,
        '',
      );
      expect(fallback.items).toHaveLength(1);
      expect(fallback.hasMore).toBe(false);
    });
  });
});
