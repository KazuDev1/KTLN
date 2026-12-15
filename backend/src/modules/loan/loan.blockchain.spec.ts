import { createLoanFixture } from './loan-test-fixture';
import { Logger } from '@nestjs/common';
import {
  BlockchainGatewayAuthorizationError,
  buildLoanApplicationEvidenceInput,
} from '@modules/blockchain/blockchain.service';

const loan = {
  id: 'loan-1',
  borrowerId: 'borrower-1',
  amount: '10000000',
  currency: 'VND',
  termMonths: 12,
  loanProductId: 1,
  submittedAt: '2026-08-13T00:00:00.000Z',
};

const confirmation = {
  status: 'CONFIRMED',
  eventId: 'LOAN_SUBMITTED:loan-1',
  transactionId: 'A'.repeat(64),
  blockNumber: '12',
  recordedAt: '2026-08-13T00:00:00.000Z',
};

afterEach(() => {
  jest.restoreAllMocks();
});
async function setup() {
  const logger = {
    error: jest.spyOn(Logger.prototype, 'error').mockImplementation(),
    warn: jest.spyOn(Logger.prototype, 'warn').mockImplementation(),
  };
  const blockchain = {
    recordLoanApplicationSubmitted: jest.fn().mockResolvedValue(confirmation),
    recordWorkflowEvent: jest
      .fn()
      .mockResolvedValue({ status: 'CONFIRMED', eventId: 'workflow-1' }),
  };
  // Reflect the actual update rather than returning a predetermined status.
  let stored = { ...loan };
  const update = jest.fn(
    (
      filter: { id: string; borrowerId: string },
      change: { $set: Record<string, unknown> },
    ) => ({
      exec: async () => {
        if (filter.id !== stored.id || filter.borrowerId !== stored.borrowerId)
          return null;
        stored = { ...stored, ...change.$set };
        return stored;
      },
    }),
  );
  const {
    deps: { submission },
  } = await createLoanFixture({
    loans: { findOneAndUpdate: update },
    blockchain,
  });
  return {
    record: submission.recordLoanApplicationEvidence.bind(submission),
    update,
    blockchain,
    logger,
  };
}

describe('LoanService blockchain submission evidence', () => {
  it('marks a submitted loan confirmed and stores Fabric references', async () => {
    const { record, update, blockchain, logger } = await setup();
    const result = await record({
      ...loan,
      acceptedInterestRatePerPeriod: '1.5',
      acceptedRepaymentPreview: { fingerprint: 'preview' },
    });

    expect(update).toHaveBeenCalledTimes(2);
    expect(update.mock.calls[0][1].$set).toMatchObject({
      blockchainStatus: 'PENDING',
      blockchainEventId: confirmation.eventId,
    });
    expect(result).toMatchObject({
      blockchainStatus: 'CONFIRMED',
      blockchainTxId: confirmation.transactionId,
      blockchainBlockNumber: confirmation.blockNumber,
      blockchainRecordedAt: new Date(confirmation.recordedAt),
      blockchainLastError: null,
    });
    expect(blockchain.recordWorkflowEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'LOAN_APPLICATION_SUBMITTED',
        aggregateId: loan.id,
        actorId: loan.borrowerId,
        details: expect.objectContaining({
          applicationHash:
            blockchain.recordLoanApplicationSubmitted.mock.calls[0][0]
              .applicationHash,
        }),
      }),
    );
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('keeps Mongo submission successful and records FAILED for Gateway authorization rejection', async () => {
    const { record, blockchain, logger } = await setup();
    blockchain.recordLoanApplicationSubmitted.mockRejectedValueOnce(
      new BlockchainGatewayAuthorizationError(401),
    );
    expect(await record(loan)).toMatchObject({
      ...loan,
      blockchainStatus: 'FAILED',
      blockchainLastError: 'BLOCKCHAIN_GATEWAY_401',
    });
    expect(blockchain.recordWorkflowEvent).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('BLOCKCHAIN_GATEWAY_401'),
    );
  });

  it('preserves confirmed evidence when the separate workflow event fails', async () => {
    const { record, blockchain, logger } = await setup();
    blockchain.recordWorkflowEvent.mockRejectedValueOnce(
      new Error('BLOCKCHAIN_GATEWAY_503: unavailable'),
    );
    expect(await record(loan)).toMatchObject({
      blockchainStatus: 'CONFIRMED',
      blockchainTxId: confirmation.transactionId,
      blockchainLastError: null,
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('BLOCKCHAIN_GATEWAY_503'),
    );
  });

  it('creates a stable hash for a complete accepted snapshot', () => {
    const baseLoan = {
      ...loan,
      purpose: 'PERSONAL_FINANCE',
      expectedDisbursementDate: '2026-08-14T00:00:00.000Z',
      acceptedInterestRatePerPeriod: '1.5',
      annualInterestRate: '18',
      expectedNumberOfRepayments: 12,
      productRepaymentEvery: 1,
      productRepaymentFrequencyType: 'months',
      productInterestRateFrequencyType: 'months',
      productAmortizationType: 'declining.balance',
      productInterestType: 'declining.balance',
      acceptedRepaymentPreview: {
        fingerprint: 'preview-fingerprint',
        totalPrincipal: 10000000,
        totalInterest: 900000,
        totalRepayment: 10900000,
        installments: [
          {
            installmentNumber: 1,
            dueDate: '2026-09-14T00:00:00.000Z',
            principal: 800000,
            interest: 100000,
            total: 900000,
          },
        ],
      },
    };

    const sameSnapshotWithDifferentObjectOrder = {
      ...baseLoan,
      acceptedRepaymentPreview: {
        installments: baseLoan.acceptedRepaymentPreview.installments,
        totalRepayment: 10900000,
        totalInterest: 900000,
        totalPrincipal: 10000000,
        fingerprint: 'preview-fingerprint',
      },
    };
    const changedTerm = { ...baseLoan, termMonths: 18 };

    const original = buildLoanApplicationEvidenceInput(baseLoan);
    const reordered = buildLoanApplicationEvidenceInput(
      sameSnapshotWithDifferentObjectOrder,
    );
    const changed = buildLoanApplicationEvidenceInput(changedTerm);
    expect(original?.applicationHash).toMatch(/^[a-f0-9]{64}$/);
    expect(reordered?.applicationHash).toBe(original?.applicationHash);
    expect(changed?.applicationHash).toMatch(/^[a-f0-9]{64}$/);
    expect(changed?.applicationHash).not.toBe(original?.applicationHash);
  });

  it('reconciles a retry from FAILED to CONFIRMED without changing the loan', async () => {
    const { record, update, blockchain } = await setup();
    blockchain.recordLoanApplicationSubmitted
      .mockRejectedValueOnce(new Error('BLOCKCHAIN_GATEWAY_503: unavailable'))
      .mockResolvedValueOnce({ ...confirmation, idempotentReplay: true });

    const failed = await record(loan);
    expect(failed).toMatchObject({
      ...loan,
      blockchainStatus: 'FAILED',
      blockchainLastError: 'BLOCKCHAIN_GATEWAY_503',
    });

    const result = await record(failed);
    expect(result).toMatchObject({
      ...loan,
      blockchainStatus: 'CONFIRMED',
      blockchainTxId: confirmation.transactionId,
      blockchainBlockNumber: confirmation.blockNumber,
      blockchainLastError: null,
    });
    await record(result);
    expect(
      update.mock.calls.map(([, change]) => change.$set.blockchainStatus),
    ).toEqual(['PENDING', 'FAILED', 'PENDING', 'CONFIRMED']);
    const calls = blockchain.recordLoanApplicationSubmitted.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1][0]).toEqual(calls[0][0]);
    expect(blockchain.recordWorkflowEvent).toHaveBeenCalledTimes(1);
  });
});
