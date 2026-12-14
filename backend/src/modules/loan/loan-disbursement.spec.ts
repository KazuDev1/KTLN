import { Mongoose } from 'mongoose';
import { Loan, LoanSchema } from './schemas/loan.schema';
import { toDecimal128 } from '@common/utils/decimal.util';

import { createLoanFixture } from './loan-test-fixture';
const LoanDocument = new Mongoose().model<Loan>(Loan.name, LoanSchema);
type Fixture = Awaited<ReturnType<typeof createLoanFixture>>;
describe('LoanService disbursement', () => {
  let execution: Fixture['execution'];
  let guards: Fixture['guards'];
  let service: Fixture['service'];
  let fineractService: Fixture['fineractService'];
  let loanModel: Fixture['loanModel'];
  let contractModel: Fixture['contractModel'];
  let notificationService: Fixture['notificationService'];
  beforeEach(async () => {
    ({
      service,
      guards,
      execution,
      fineractService,
      loanModel,
      contractModel,
      notificationService,
    } = await createLoanFixture());
  });
  describe('PHASE 11 - Disbursement', () => {
    let mockLoan: any;
    const loanId = 'loan-2';

    beforeEach(() => {
      mockLoan = {
        _id: loanId,
        id: loanId,
        borrowerId: 'borrower-1',
        status: 'FUNDED',
        amount: toDecimal128(5000000),
        currency: 'VND',
        fundedAmount: toDecimal128(5000000),
        loanProductId: 1,
        termMonths: 12,
        expectedDisbursementDate: new Date('2026-08-10'),
        receivingAccountId: 'acc-1',
        fineractLoanId: 'core-loan-1',
        fineractProvisioningStatus: 'PROVISIONED',
        fineractDisbursementStatus: null,
        save: jest.fn().mockResolvedValue(true),
      };

      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockImplementation(() => Promise.resolve(mockLoan)),
      });

      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockImplementation(() =>
          Promise.resolve({
            ...mockLoan,
            fineractDisbursementStatus: 'DISBURSING',
            save: mockLoan.save,
          }),
        ),
      });

      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ status: 'ACTIVE', type: 'LOAN' }),
      });

      fineractService.findClient = jest.fn().mockResolvedValue({ id: 100 });
      fineractService.verifySavingsAccountOwnership = jest
        .fn()
        .mockResolvedValue(true);

      fineractService.getLoan = jest.fn().mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.submitted.and.pending.approval' },
        principal: 5000000,
        summary: { principalOutstanding: 5000000 },
      });

      fineractService.approveLoan = jest
        .fn()
        .mockResolvedValue({ success: true });
      fineractService.disburseLoan = jest
        .fn()
        .mockResolvedValue({ success: true });
    });

    it('1. missing Contract -> reject', async () => {
      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });
      await expect(
        service.disburseFineractLoan(loanId, 'staff-1'),
      ).rejects.toThrow('An ACTIVE contract is required');
    });

    it('2. fundedAmount mismatch -> reject', async () => {
      mockLoan.fundedAmount = toDecimal128(4000000);
      await expect(
        service.disburseFineractLoan(loanId, 'staff-1'),
      ).rejects.toThrow('Funding integrity check failed');
    });

    it('3. Fineract pending approval -> approve then disburse', async () => {
      fineractService.getLoan.mockReset();
      fineractService.getLoan.mockResolvedValueOnce({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.submitted.and.pending.approval' },
        summary: { principalOutstanding: 5000000 },
      });
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 5000000 },
      });
      const result = await service.disburseFineractLoan(loanId, 'staff-1');
      expect(fineractService.approveLoan).toHaveBeenCalled();
      expect(fineractService.disburseLoan).toHaveBeenCalled();
      expect(result.status).toBe('ACTIVE');
      expect(result.fineractDisbursementStatus).toBe('DISBURSED');
      expect(notificationService.create).toHaveBeenCalled();
    });

    it('4. Fineract already approved -> skip approve, disburse', async () => {
      fineractService.getLoan.mockReset();
      fineractService.getLoan.mockResolvedValueOnce({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.approved' },
        summary: { principalOutstanding: 5000000 },
      });
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 5000000 },
      });
      await service.disburseFineractLoan(loanId, 'staff-1');
      expect(fineractService.approveLoan).not.toHaveBeenCalled();
      expect(fineractService.disburseLoan).toHaveBeenCalled();
    });

    it('5. Fineract already disbursed -> reconcile only', async () => {
      fineractService.getLoan.mockReset();
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 5000000 },
      });
      await service.disburseFineractLoan(loanId, 'staff-1');
      expect(fineractService.approveLoan).not.toHaveBeenCalled();
      expect(fineractService.disburseLoan).not.toHaveBeenCalled();
      expect(mockLoan.save).toHaveBeenCalled();
    });

    it('6. concurrent requests -> <=1 disburse call', async () => {
      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });
      loanModel.findOne
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue(mockLoan),
        })
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue({
            ...mockLoan,
            fineractDisbursementStatus: 'DISBURSING',
          }),
        });
      await expect(
        service.disburseFineractLoan(loanId, 'staff-1'),
      ).rejects.toThrow('Loan is currently being disbursed by another process');
    });

    it('7. stale DISBURSING recovers', async () => {
      mockLoan.fineractDisbursementStatus = 'DISBURSING';
      mockLoan.fineractDisbursementAttemptAt = new Date(Date.now() - 100000);
      fineractService.getLoan.mockReset();

      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 5000000 },
      });

      const result = await service.disburseFineractLoan(loanId, 'staff-1');
      expect(result.fineractDisbursementStatus).toBe('DISBURSED');
      expect(fineractService.disburseLoan).not.toHaveBeenCalled();
    });

    it('8. missing Fineract outstanding does NOT silently use Loan.amount', async () => {
      fineractService.getLoan.mockReset();
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: {}, // Missing principalOutstanding
      });
      await expect(
        service.disburseFineractLoan(loanId, 'staff-1'),
      ).rejects.toThrow('Fineract servicing outstanding is unavailable');
    });

    it('9. post-payment mock outstanding decreases, original amount unchanged', async () => {
      mockLoan.amount = toDecimal128(5000000);

      fineractService.getLoan.mockReset();
      fineractService.getLoan.mockResolvedValue({
        id: 1,
        accountNo: 'LN-1',
        status: { code: 'loanStatusType.active' },
        summary: { principalOutstanding: 4000000 },
      });

      const result = await service.disburseFineractLoan(loanId, 'staff-1');

      expect(result.amount.toString()).toBe('5000000.00');
      expect(result.outstandingPrincipal.toString()).toBe('4000000.00');
    });
  });

  describe('PHASE 11B - Disbursement approval orchestration', () => {
    const loanId = 'loan-disbursement-approval';
    const buildLoan = (overrides: Record<string, unknown> = {}) => ({
      id: loanId,
      _id: loanId,
      borrowerId: 'borrower-1',
      status: 'FUNDED',
      amount: toDecimal128(50_000_000),
      fundedAmount: toDecimal128(50_000_000),
      currency: 'VND',
      applicationSignatureStatus: 'SIGNED',
      signedApplicationContractHash: 'application-hash',
      disbursementDecisionMode: null,
      disbursementApprovalStatus: null,
      disbursementStatus: null,
      ...overrides,
    });

    const finalAgreement = {
      scope: 'FUNDED',
      status: 'ACTIVE',
      finalizedAt: new Date(),
      borrowerAcceptance: { signatureId: 'borrower-signature' },
      investorAcceptanceIds: ['acceptance-1'],
      investorAcceptancesSnapshot: [
        { acceptanceId: 'acceptance-1', amount: 50_000_000 },
      ],
    };

    it('restores the completed DEV custody transfer once using the original provider key', async () => {
      const funding = {
        type: 'INVESTMENT_FUNDING',
        status: 'COMPLETED',
        fromUserId: 'investor-1',
        fromSavingsAccountId: 'dev-savings-before-restart',
        toSavingsAccountId: 'dev-settlement-savings',
        amount: toDecimal128(50_000_000),
        currency: 'VND',
        providerReference: 'dev-transfer-original',
        providerExternalReference: 'funding-original',
        fineractTransactionId: 'funding-original',
      };
      const query = {
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([funding]),
      };
      const find = jest.fn().mockReturnValue(query);
      Object.assign(guards, {
        financialMovementModel: { find },
        banking: {
          getDefaultBankAccount: jest
            .fn()
            .mockResolvedValue({ id: 'dev-savings-recreated' }),
        },
      });
      fineractService.isDevelopmentProvider = jest.fn().mockReturnValue(true);
      fineractService.getSettlementSavingsAccountId = jest
        .fn()
        .mockReturnValue('dev-settlement-savings');
      fineractService.getSavingsAccount = jest
        .fn()
        .mockImplementation(async (id: string) => ({
          id,
          clientId:
            id === 'dev-settlement-savings'
              ? 'settlement-client'
              : 'investor-client',
        }));
      const transfer = { providerReference: 'dev-transfer-replayed' };
      fineractService.findSavingsTransfer = jest
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValue(transfer);
      fineractService.transferSavingsFunds = jest
        .fn()
        .mockResolvedValue(transfer);

      await expect(
        guards.restoreDevelopmentCustodyFunding(
          Object.assign(new Loan(), buildLoan()),
        ),
      ).resolves.toBe(true);
      await expect(
        guards.restoreDevelopmentCustodyFunding(
          Object.assign(new Loan(), buildLoan()),
        ),
      ).resolves.toBe(false);
      expect(fineractService.transferSavingsFunds).toHaveBeenCalledTimes(1);
      expect(fineractService.transferSavingsFunds).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 50_000_000,
          externalReference: 'funding-original',
          fromSavingsAccountId: 'dev-savings-recreated',
          toSavingsAccountId: 'dev-settlement-savings',
        }),
      );

      query.exec.mockResolvedValue([
        funding,
        { type: 'BORROWER_DISBURSEMENT' },
      ]);
      await expect(
        guards.restoreDevelopmentCustodyFunding(
          Object.assign(new Loan(), buildLoan()),
        ),
      ).resolves.toBe(false);
      fineractService.isDevelopmentProvider.mockReturnValue(false);
      find.mockClear();
      await expect(
        guards.restoreDevelopmentCustodyFunding(
          Object.assign(new Loan(), buildLoan()),
        ),
      ).resolves.toBe(false);
      expect(find).not.toHaveBeenCalled();
      expect(fineractService.transferSavingsFunds).toHaveBeenCalledTimes(1);
    });

    beforeEach(() => {
      const loan = buildLoan();
      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(loan),
      });
      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...loan,
          disbursementDecisionMode: 'MANUAL',
          disbursementApprovalStatus: 'PENDING',
          disbursementStatus: 'PENDING',
          disbursementThresholdSnapshot: toDecimal128(30_000_000),
        }),
      });
      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(finalAgreement),
      });
      fineractService.findClient = jest
        .fn()
        .mockResolvedValue({ id: 'client-1' });
      fineractService.verifySavingsAccountOwnership = jest
        .fn()
        .mockResolvedValue(true);
      fineractService.getSavingsAccount = jest
        .fn()
        .mockImplementation((id: string) =>
          Promise.resolve({
            id,
            active: true,
            status: 'ACTIVE',
            currencyCode: 'VND',
            availableBalance: 100_000_000,
            clientId: id === 'settlement-1' ? 'settlement-client' : 'client-1',
          }),
        );
    });

    it('automatically starts disbursement regardless of loan amount', async () => {
      const automatic = {
        ...buildLoan(),
        disbursementDecisionMode: 'AUTO',
        disbursementApprovalStatus: 'AUTO_APPROVED',
        disbursementStatus: 'PENDING',
      };
      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(automatic),
      });
      const execute = jest
        .spyOn(execution, 'executeDisbursement')
        .mockResolvedValue(new LoanDocument(automatic));

      const result = await service.evaluateDisbursementPolicy(loanId);
      expect(result.disbursementDecisionMode).toBe('AUTO');
      expect(result.disbursementApprovalStatus).toBe('AUTO_APPROVED');
      expect(execute).toHaveBeenCalledWith(loanId, 'SYSTEM');
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ id: loanId }),
        expect.objectContaining({
          $set: expect.objectContaining({
            disbursementDecisionMode: 'AUTO',
            disbursementApprovalStatus: 'AUTO_APPROVED',
          }),
        }),
        expect.any(Object),
      );
    });

    it('rejects the retired manual approval operation', async () => {
      await expect(
        service.approveDisbursement(loanId, 'staff-1'),
      ).rejects.toThrow('Manual disbursement approval has been retired');
    });

    it('auto-approves strictly below the default threshold and delegates to one executor', async () => {
      const loan = buildLoan({
        amount: toDecimal128(5_000_000),
        fundedAmount: toDecimal128(5_000_000),
      });
      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(loan),
      });
      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...finalAgreement,
          investorAcceptancesSnapshot: [
            { acceptanceId: 'acceptance-1', amount: 5_000_000 },
          ],
        }),
      });
      const autoApproved = {
        ...loan,
        disbursementDecisionMode: 'AUTO',
        disbursementApprovalStatus: 'AUTO_APPROVED',
        disbursementStatus: 'PENDING',
      };
      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(autoApproved),
      });
      const execute = jest
        .spyOn(execution, 'executeDisbursement')
        .mockResolvedValue(new LoanDocument(autoApproved));

      const result = await service.evaluateDisbursementPolicy(loanId);
      expect(result.disbursementDecisionMode).toBe('AUTO');
      expect(result.disbursementApprovalStatus).toBe('AUTO_APPROVED');
      expect(execute).toHaveBeenCalledWith(loanId, 'SYSTEM');
    });
  });
});
