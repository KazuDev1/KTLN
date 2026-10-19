import {
  BlockchainGatewayAuthorizationError,
  BlockchainService,
} from '@modules/blockchain/blockchain.service';
import { LoanService } from './loan.service';

describe('LoanService blockchain submission evidence', () => {
  it('marks a submitted loan confirmed and stores Fabric references', async () => {
    const service = Object.create(LoanService.prototype);
    const update = jest
      .fn()
      .mockResolvedValue({ id: 'loan-1', blockchainStatus: 'CONFIRMED' });
    service.loans = { findOneAndUpdate: update };
    service.blockchain = {
      recordLoanApplicationSubmitted: jest.fn().mockResolvedValue({
        status: 'CONFIRMED',
        eventId: 'LOAN_SUBMITTED:loan-1',
        transactionId: 'A'.repeat(64),
        blockNumber: '12',
        recordedAt: '2026-08-13T00:00:00.000Z',
      }),
    } as Partial<BlockchainService>;

    const result = await service.recordLoanApplicationEvidence({
      id: 'loan-1',
      borrowerId: 'borrower-1',
      amount: '10000000',
      currency: 'VND',
      termMonths: 12,
      loanProductId: 1,
      submittedAt: '2026-08-13T00:00:00.000Z',
      acceptedInterestRatePerPeriod: '1.5',
      acceptedRepaymentPreview: { fingerprint: 'preview' },
    });

    expect(result.blockchainStatus).toBe('CONFIRMED');
    expect(update).toHaveBeenCalledTimes(2);
    expect(update.mock.calls[1][1].$set).toMatchObject({
      blockchainStatus: 'CONFIRMED',
      blockchainTxId: 'A'.repeat(64),
      blockchainBlockNumber: '12',
    });
  });

  it('keeps Mongo submission successful and records FAILED for Gateway authorization rejection', async () => {
    const service = Object.create(LoanService.prototype);
    const update = jest
      .fn()
      .mockResolvedValue({ id: 'loan-1', blockchainStatus: 'FAILED' });
    service.loans = { findOneAndUpdate: update };
    service.logger = { error: jest.fn() };
    service.blockchain = {
      recordLoanApplicationSubmitted: jest
        .fn()
        .mockRejectedValue(new BlockchainGatewayAuthorizationError(401)),
    } as Partial<BlockchainService>;

    const result = await service.recordLoanApplicationEvidence({
      id: 'loan-1',
      borrowerId: 'borrower-1',
      amount: '10000000',
      currency: 'VND',
      termMonths: 12,
      loanProductId: 1,
      submittedAt: '2026-08-13T00:00:00.000Z',
    });

    expect(result.blockchainStatus).toBe('FAILED');
    expect(update.mock.calls[1][1].$set.blockchainLastError).toBe(
      'BLOCKCHAIN_GATEWAY_401',
    );
    expect(service.logger.error).toHaveBeenCalledWith(
      expect.stringContaining('BLOCKCHAIN_GATEWAY_401'),
    );
  });

  it('creates a stable hash for a complete accepted snapshot', () => {
    const service = Object.create(LoanService.prototype);
    const baseLoan = {
      id: 'loan-1',
      borrowerId: 'borrower-1',
      amount: '10000000',
      currency: 'VND',
      termMonths: 12,
      loanProductId: 1,
      purpose: 'PERSONAL_FINANCE',
      submittedAt: '2026-08-13T00:00:00.000Z',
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

    expect(
      service.buildLoanApplicationEvidenceInput(baseLoan).applicationHash,
    ).toBe(
      service.buildLoanApplicationEvidenceInput(
        sameSnapshotWithDifferentObjectOrder,
      ).applicationHash,
    );
    expect(
      service.buildLoanApplicationEvidenceInput(changedTerm).applicationHash,
    ).not.toBe(
      service.buildLoanApplicationEvidenceInput(baseLoan).applicationHash,
    );
  });

  it('reconciles a retry from FAILED to CONFIRMED without changing the loan', async () => {
    const service = Object.create(LoanService.prototype);
    const update = jest.fn().mockResolvedValue({
      id: 'loan-1',
      blockchainStatus: 'CONFIRMED',
    });
    service.loans = { findOneAndUpdate: update };
    service.logger = { error: jest.fn() };
    service.blockchain = {
      recordLoanApplicationSubmitted: jest
        .fn()
        .mockRejectedValueOnce(new Error('BLOCKCHAIN_GATEWAY_503: unavailable'))
        .mockResolvedValueOnce({
          status: 'CONFIRMED',
          eventId: 'LOAN_SUBMITTED:loan-1',
          transactionId: 'A'.repeat(64),
          blockNumber: '12',
          recordedAt: '2026-08-13T00:00:00.000Z',
          idempotentReplay: true,
        }),
    } as Partial<BlockchainService>;
    const loan = {
      id: 'loan-1',
      borrowerId: 'borrower-1',
      amount: '10000000',
      currency: 'VND',
      termMonths: 12,
      loanProductId: 1,
      submittedAt: '2026-08-13T00:00:00.000Z',
    };

    await service.recordLoanApplicationEvidence(loan);
    const result = await service.recordLoanApplicationEvidence(loan);

    expect(result.blockchainStatus).toBe('CONFIRMED');
    expect(update.mock.calls.at(-1)[1].$set).toMatchObject({
      blockchainStatus: 'CONFIRMED',
      blockchainTxId: 'A'.repeat(64),
      blockchainBlockNumber: '12',
      blockchainLastError: null,
    });
  });
});
