import { LoanPreviewService } from './loan-preview.service';
import { DEFAULT_EARLY_SETTLEMENT_POLICY } from './early-settlement.policy';

import { createLoanFixture, baseProfile } from './loan-test-fixture';
type Fixture = Awaited<ReturnType<typeof createLoanFixture>>;
describe('LoanService submission', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });
  let deps: Fixture['deps'];
  let service: Fixture['service'];
  let profileModel: Fixture['profileModel'];
  let fineractService: Fixture['fineractService'];
  let loanModel: Fixture['loanModel'];
  let creditScoringPort: Fixture['creditScoringPort'];
  let contractModel: Fixture['contractModel'];
  beforeEach(async () => {
    ({
      deps,
      service,
      profileModel,
      fineractService,
      loanModel,
      creditScoringPort,
      contractModel,
    } = await createLoanFixture());
  });
  describe('submitLoan', () => {
    beforeEach(() => {
      jest.spyOn(deps.eligibility, 'checkEligibility').mockResolvedValue({
        eligible: true,
        reasons: [],
      });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 706 });
      creditScoringPort.scoreLoan.mockResolvedValue({
        score: 450,
        probabilityOfDefault: 0.1,
        riskLevel: 'LOW',
        recommendation: 'REVIEW',
        modelVersion: 'dev-mock-v1',
      });

      loanModel.findOne.mockResolvedValue({
        _id: 'draft-1',
        id: 'draft-1',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        applicationSignatureStatus: 'SIGNED',
        currentApplicationContractId: 'application-contract-v1',
        currentApplicationContractVersion: 1,
        signedApplicationContractHash: 'application-contract-hash',
        loanIntent: 'PERSONAL',
        loanProductId: 1,
        amount: 10000000,
        termMonths: 6,
        expectedNumberOfRepayments: 6,
        expectedDisbursementDate: new Date(),
        receivingAccountId: 'acc-1',
        acceptedInterestRatePerPeriod: 1.5,
      });

      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          documentHash: 'application-contract-hash',
          previewFingerprint: 'MOCK_FINGERPRINT',
          termsSnapshot: {
            amount: 10000000,
            annualInterestRate: 1.5,
            termMonths: 6,
            platformFeeSnapshot: {
              policyVersion: 5,
              tierId: 'signed-tier-v5',
              percentageRate: 0.02,
              percentageAmount: 200_000,
              fixedAmount: 50_000,
              minFee: null,
              maxFee: null,
              platformFee: 250_000,
              grossPrincipal: 10_000_000,
              netDisbursementAmount: 9_750_000,
            },
          },
          version: 1,
        }),
      });

      fineractService.findClient = jest.fn().mockResolvedValue({ id: 100 });
      fineractService.verifySavingsAccountOwnership = jest
        .fn()
        .mockResolvedValue(true);
      fineractService.listLoanProducts.mockResolvedValue([
        {
          id: 1,
          name: 'P2P Consumer Loan',
          shortName: 'P2PC',
          status: 'loanProduct.active',
          minPrincipal: 100000,
          maxPrincipal: 100000000,
          interestRatePerPeriod: 1.5,
          minInterestRatePerPeriod: 1.0,
          maxInterestRatePerPeriod: 2.0,
          repaymentEvery: 1,
          repaymentFrequencyType: {
            id: 2,
            code: 'repaymentFrequency.periodMonths',
          },
          interestRateFrequencyType: {
            id: 2,
            code: 'interestRateFrequency.periodMonths',
          },
          amortizationType: { id: 1, code: 'amortization.equal' },
          interestType: { id: 0, code: 'interest.decliningBalance' },
          interestCalculationPeriodType: {
            id: 1,
            code: 'interestCalculationPeriodType.same.as.repayment.period',
          },
          transactionProcessingStrategyCode: 'mifos-standard-strategy',
        },
      ]);
      fineractService.calculateLoanSchedule = jest.fn().mockResolvedValue({
        totalRepaymentExpected: 10150000,
        periods: [],
      });
      jest
        .spyOn(LoanPreviewService.prototype, 'generatePreviewFingerprint')
        .mockReturnValue('MOCK_FINGERPRINT');
      loanModel.findOneAndUpdate.mockResolvedValue({
        _id: 'draft-1',
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
        termMonths: 6,
        loanProductId: 1,
        submittedAt: new Date(),
      });
    });

    it('should submit a valid draft successfully', async () => {
      const currentPolicy = {
        quote: jest.fn().mockResolvedValue({ platformFee: 500_000 }),
      };
      Object.assign(deps.preview, { platformFeePolicy: currentPolicy });
      const result = await service.submitLoan('user-1', 'draft-1', {
        previewFingerprint: 'MOCK_FINGERPRINT',
      });
      expect(result.status).toBe('APPLICATION');
      expect(result.applicationStep).toBe('RECEIVED');
      expect(loanModel.findOneAndUpdate).toHaveBeenCalled();
      expect(currentPolicy.quote).not.toHaveBeenCalled();
      const submissionUpdate = loanModel.findOneAndUpdate.mock.calls[0][1].$set;
      expect(submissionUpdate.acceptedPlatformFee.toString()).toBe(
        '250000.0000',
      );
      expect(submissionUpdate.netDisbursementAmount.toString()).toBe(
        '9750000.0000',
      );
    });

    it('keeps the borrower-signed early settlement policy when admin settings change before later processing', async () => {
      const signedPolicy = {
        ...structuredClone(DEFAULT_EARLY_SETTLEMENT_POLICY),
        policyVersion: 4,
      };
      const changedAdminPolicy = {
        ...structuredClone(DEFAULT_EARLY_SETTLEMENT_POLICY),
        policyVersion: 5,
        tiers: DEFAULT_EARLY_SETTLEMENT_POLICY.tiers.map((tier, index) => ({
          ...tier,
          rate: [0, 0.01, 0.02, 0.04][index],
        })),
      };
      const signedAt = new Date('2026-02-03T04:05:06.000Z');
      contractModel.findOne.mockReturnValueOnce({
        exec: jest.fn().mockResolvedValue({
          documentHash: 'application-contract-hash',
          previewFingerprint: 'MOCK_FINGERPRINT',
          signedAt,
          termsSnapshot: {
            amount: 10000000,
            annualInterestRate: 1.5,
            termMonths: 6,
            earlySettlementPolicy: signedPolicy,
            platformFeeSnapshot: {
              policyVersion: 5,
              tierId: 'signed-tier-v5',
              percentageRate: 0.02,
              percentageAmount: 200_000,
              fixedAmount: 50_000,
              minFee: null,
              maxFee: null,
              platformFee: 250_000,
              grossPrincipal: 10_000_000,
              netDisbursementAmount: 9_750_000,
            },
          },
          version: 1,
        }),
      });
      const getCurrentAdminPolicy = jest
        .fn()
        .mockResolvedValue({ value: changedAdminPolicy });
      Object.assign(deps.preview, {
        systemSettings: { getSection: getCurrentAdminPolicy },
      });

      await service.submitLoan('user-1', 'draft-1', {
        previewFingerprint: 'MOCK_FINGERPRINT',
      });

      const submissionUpdate = loanModel.findOneAndUpdate.mock.calls[0][1].$set;
      expect(submissionUpdate.earlySettlementPolicySnapshot).toEqual({
        ...signedPolicy,
        snapshotAt: signedAt.toISOString(),
      });
      expect(getCurrentAdminPolicy).not.toHaveBeenCalled();
    });

    it('rejects an unsigned draft before schedule recalculation or AI scoring', async () => {
      loanModel.findOne.mockResolvedValue({
        _id: 'draft-unsigned',
        id: 'draft-unsigned',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        applicationSignatureStatus: 'PENDING',
        currentApplicationContractId: 'application-contract-v1',
        currentApplicationContractVersion: 1,
        signedApplicationContractHash: null,
      });

      await expect(
        service.submitLoan('user-1', 'draft-unsigned', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toMatchObject({ code: 'LOAN_SIGNATURE_REQUIRED' });
      expect(fineractService.calculateLoanSchedule).not.toHaveBeenCalled();
      expect(creditScoringPort.scoreLoan).not.toHaveBeenCalled();
    });

    it('should fail if eligibility changed', async () => {
      jest.spyOn(deps.eligibility, 'checkEligibility').mockResolvedValue({
        eligible: false,
        reasons: ['Score too low'],
      });

      await expect(
        service.submitLoan('user-1', 'draft-1', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toThrow('Borrower is no longer eligible');
    });

    it('rejects a draft when the current borrower limit decreases before submit', async () => {
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 500 });
      loanModel.findOne.mockResolvedValue({
        _id: 'draft-1',
        id: 'draft-1',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        loanProductId: 1,
        applicationSignatureStatus: 'SIGNED',
        currentApplicationContractId: 'application-contract-v1',
        currentApplicationContractVersion: 1,
        signedApplicationContractHash: 'application-contract-hash',
        loanIntent: 'PERSONAL',
        amount: 21000000,
        termMonths: 6,
        expectedNumberOfRepayments: 6,
        expectedDisbursementDate: new Date(),
        receivingAccountId: 'acc-1',
        acceptedInterestRatePerPeriod: 1.5,
      });

      await expect(
        service.submitLoan('user-1', 'draft-1', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          error: 'LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT',
          effectiveLimit: 20000000,
        }),
      });
      expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('should fail if preview is stale', async () => {
      jest
        .spyOn(LoanPreviewService.prototype, 'generatePreviewFingerprint')
        .mockReturnValue('CHANGED_FINGERPRINT');

      await expect(
        service.submitLoan('user-1', 'draft-1', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toThrow(
        'Loan product terms have changed. Please review the new repayment schedule.',
      );
    });

    it('rejects a draft without a loan intent before recalculating its schedule', async () => {
      loanModel.findOne.mockResolvedValue({
        _id: 'draft-no-intent',
        id: 'draft-no-intent',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        applicationSignatureStatus: 'SIGNED',
        currentApplicationContractId: 'application-contract-v1',
        currentApplicationContractVersion: 1,
        signedApplicationContractHash: 'application-contract-hash',
        loanIntent: null,
      });

      await expect(
        service.submitLoan('user-1', 'draft-no-intent', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toMatchObject({ code: 'LOAN_AI_INPUT_INCOMPLETE' });
      expect(fineractService.findClient).not.toHaveBeenCalled();
    });

    it('should fail if schedule changed but total is same (same-total/different-schedule)', async () => {
      fineractService.calculateLoanSchedule = jest.fn().mockResolvedValue({
        totalRepaymentExpected: 10150000, // same total
        periods: [
          {
            period: 1,
            dueDate: [2026, 8, 10],
            principalDue: 5000000,
            interestDue: 75000,
            totalDueForPeriod: 5075000,
          },
          {
            period: 2,
            dueDate: [2026, 9, 10],
            principalDue: 5000000,
            interestDue: 75000,
            totalDueForPeriod: 5075000,
          }, // changed schedule
        ],
      });

      // The mock fingerprint generator needs to be restored to actually calculate the difference,
      // but since we already spy on it, we can just return a different fingerprint.
      jest
        .spyOn(LoanPreviewService.prototype, 'generatePreviewFingerprint')
        .mockReturnValue('DIFFERENT_SCHEDULE_FINGERPRINT');

      await expect(
        service.submitLoan('user-1', 'draft-1', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toThrow(
        'Loan product terms have changed. Please review the new repayment schedule.',
      );
    });

    it('should prevent double submission (not found/updated)', async () => {
      fineractService.calculateLoanSchedule = jest.fn().mockResolvedValue({
        totalRepaymentExpected: 11800,
        periods: [],
      });
      loanModel.findOneAndUpdate.mockResolvedValue(null);

      await expect(
        service.submitLoan('user-1', 'draft-1', {
          previewFingerprint: 'MOCK_FINGERPRINT',
        }),
      ).rejects.toThrow(
        'Failed to submit loan. It may have been concurrently modified.',
      );
    });

    it('should return loan if already submitted (idempotency)', async () => {
      loanModel.findOne.mockResolvedValue({
        _id: 'draft-1',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
      });

      const result = await service.submitLoan('user-1', 'draft-1', {
        previewFingerprint: 'MOCK_FINGERPRINT',
      });

      expect(result.status).toBe('APPLICATION');
      expect(result.applicationStep).toBe('RECEIVED');
      expect(fineractService.findClient).not.toHaveBeenCalled();
      expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });
});
