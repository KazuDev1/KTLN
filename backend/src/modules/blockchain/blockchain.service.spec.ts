import {
  BlockchainEvidenceIntegrityError,
  BlockchainService,
  canonicalSerialize,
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

  beforeEach(() => {
    process.env.BLOCKCHAIN_ENABLED = 'true';
    process.env.BLOCKCHAIN_GATEWAY_URL = 'http://localhost:8088';
  });

  afterEach(() => {
    if (originalEnabled === undefined) delete process.env.BLOCKCHAIN_ENABLED;
    else process.env.BLOCKCHAIN_ENABLED = originalEnabled;
    if (originalGateway === undefined)
      delete process.env.BLOCKCHAIN_GATEWAY_URL;
    else process.env.BLOCKCHAIN_GATEWAY_URL = originalGateway;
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
});
