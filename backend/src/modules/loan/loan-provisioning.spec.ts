import { toDecimal128 } from '@common/utils/decimal.util';

import { createLoanFixture } from './loan-test-fixture';
type Fixture = Awaited<ReturnType<typeof createLoanFixture>>;
describe('LoanService provisioning', () => {
  let service: Fixture['service'];
  let fineractService: Fixture['fineractService'];
  let loanModel: Fixture['loanModel'];
  let contractModel: Fixture['contractModel'];
  beforeEach(async () => {
    ({ service, fineractService, loanModel, contractModel } =
      await createLoanFixture());
  });
  describe('Phase 10 - Fineract Loan Provisioning', () => {
    const loanId = 'loan-1';
    const borrowerId = 'user-1';

    let mockLoan: any;
    let mockProduct: any;

    beforeEach(() => {
      mockLoan = {
        _id: loanId,
        id: loanId,
        borrowerId,
        status: 'FUNDED',
        amount: toDecimal128(5000000),
        currency: 'VND',
        fundedAmount: toDecimal128(5000000),
        loanProductId: 1,
        termMonths: 12,
        expectedNumberOfRepayments: 12,
        productRepaymentEvery: 1,
        productInterestRatePerPeriod: toDecimal128(10),
        productRepaymentFrequencyType: 'repaymentFrequency.periodMonths',
        productInterestRateFrequencyType: 'interest.month',
        productAmortizationType: 'amortization.equal',
        productInterestType: 'interest.decliningBalance',
        fineractProvisioningStatus: null,
        fineractLoanId: null,
        save: jest.fn().mockResolvedValue(true),
      };

      mockProduct = {
        id: 1,
        repaymentFrequencyType: {
          id: 2,
          code: 'repaymentFrequency.periodMonths',
        },
        interestRateFrequencyType: { id: 2, code: 'interest.month' },
        amortizationType: { id: 1, code: 'amortization.equal' },
        interestType: { id: 0, code: 'interest.decliningBalance' },
        currency: { code: 'VND' },
      };

      loanModel.findOne.mockReturnValue({
        exec: jest.fn().mockImplementation(() => Promise.resolve(mockLoan)),
      });

      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockImplementation(() =>
          Promise.resolve({
            ...mockLoan,
            fineractProvisioningStatus: 'PROVISIONING',
            save: mockLoan.save,
          }),
        ),
      });

      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ status: 'ACTIVE' }),
      });

      fineractService.findClient = jest.fn().mockResolvedValue({ id: 100 });
      fineractService.findLoanByExternalId = jest.fn().mockResolvedValue(null);
      fineractService.listLoanProducts = jest
        .fn()
        .mockResolvedValue([mockProduct]);
      fineractService.createLoan = jest.fn().mockResolvedValue({
        loanId: 200,
        loanAccountNo: 'LN-200',
      });
    });

    it('1. FUNDED + ACTIVE Contract provisions successfully', async () => {
      const result = await service.provisionFineractLoan(loanId);
      expect(result.fineractLoanId).toBe('200');
      expect(result.fineractProvisioningStatus).toBe('PROVISIONED');
      expect(fineractService.createLoan).toHaveBeenCalled();
    });

    it('2. Contract missing -> reject', async () => {
      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'An ACTIVE contract is required',
      );
    });

    it('3. Contract PENDING -> reject', async () => {
      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ status: 'PENDING' }),
      });
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'An ACTIVE contract is required',
      );
    });

    it('4. non-FUNDED Loan -> reject', async () => {
      mockLoan.status = 'APPROVED';
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'must be in FUNDED state',
      );
    });

    it('5. fundedAmount != amount -> reject', async () => {
      mockLoan.fundedAmount = toDecimal128(4000000);
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'Funding integrity check failed',
      );
    });

    it('6. missing Fineract Client -> proper error', async () => {
      fineractService.findClient = jest.fn().mockResolvedValue(null);
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'linked Fineract Client',
      );
    });

    it('7. accepted principal used', async () => {
      await service.provisionFineractLoan(loanId);
      const createPayload = fineractService.createLoan.mock.calls[0][0];
      expect(createPayload.principal).toBe(5000000);
    });

    it('provisions the signed 24-period term within the product range despite a 12-period default', async () => {
      mockProduct.numberOfRepayments = 12;
      mockProduct.minNumberOfRepayments = 3;
      mockProduct.maxNumberOfRepayments = 36;
      mockLoan.termMonths = 24;
      mockLoan.expectedNumberOfRepayments = 24;

      await expect(
        service.provisionFineractLoan(loanId),
      ).resolves.toMatchObject({
        fineractProvisioningStatus: 'PROVISIONED',
      });
      expect(fineractService.createLoan).toHaveBeenCalledWith(
        expect.objectContaining({
          loanTermFrequency: 24,
          numberOfRepayments: 24,
        }),
      );
    });

    it.each([2, 37])(
      'rejects %i signed periods outside the current product range',
      async (periods) => {
        mockProduct.numberOfRepayments = 12;
        mockProduct.minNumberOfRepayments = 3;
        mockProduct.maxNumberOfRepayments = 36;
        mockLoan.termMonths = periods;
        mockLoan.expectedNumberOfRepayments = periods;

        await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
          'Core product terms have changed incompatibly',
        );
        expect(fineractService.createLoan).not.toHaveBeenCalled();
      },
    );

    it('attaches the signed backend fee to Fineract as an exact flat disbursement charge', async () => {
      mockLoan.acceptedPlatformFee = toDecimal128(1_500_000);
      mockLoan.platformFeePolicyVersion = 4;
      mockProduct.charges = [
        {
          id: 1,
          name: 'P2P Platform Service Fee',
          amount: 1,
          chargeTimeType: { id: 1 },
          chargeCalculationType: { id: 2 },
          chargePaymentMode: { id: 0 },
          penalty: false,
        },
      ];
      await service.provisionFineractLoan(loanId);
      expect(
        fineractService.createLoan.mock.calls[0][0].charges,
      ).toContainEqual({
        chargeId: 1,
        amount: 1_500_000,
        chargeTimeType: 1,
        chargeCalculationType: 1,
        chargePaymentMode: 0,
        externalId: 'PLATFORM_FEE:loan-1:CHARGE',
      });
    });

    it('11. current Product change does not silently change payload (rejects instead)', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...mockProduct,
          interestType: { id: 1, code: 'interest.flat' }, // Changed in core!
        },
      ]);
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'Core product terms have changed incompatibly',
      );
    });

    it('16. duplicate API retry -> same Fineract Loan (findLoanByExternalId)', async () => {
      fineractService.findLoanByExternalId = jest.fn().mockResolvedValue({
        id: 300,
        accountNo: 'LN-300',
      });
      const result = await service.provisionFineractLoan(loanId);
      expect(result.fineractLoanId).toBe('300');
      expect(fineractService.createLoan).not.toHaveBeenCalled();
    });

    it('17. concurrent provisioning -> one core Loan', async () => {
      loanModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null), // Lock fail
      });
      loanModel.findOne
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue(mockLoan),
        })
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue({
            ...mockLoan,
            fineractProvisioningStatus: 'PROVISIONING',
          }),
        });
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'Loan is currently being provisioned by another process',
      );
    });

    it('18. crash-after-core-create reconciliation -> no duplicate createLoan', async () => {
      // Simulate: Mongo = PROVISIONING, Fineract = EXISTS
      mockLoan.fineractProvisioningStatus = 'PROVISIONING';
      mockLoan.fineractProvisioningAttemptAt = new Date(Date.now() - 100000); // stale

      fineractService.findLoanByExternalId = jest.fn().mockResolvedValue({
        id: 123,
        accountNo: 'LN-123',
      });

      const result = await service.provisionFineractLoan(loanId);
      expect(result.fineractLoanId).toBe('123');
      expect(fineractService.createLoan).not.toHaveBeenCalled();
    });

    it('19. stale PROVISIONING + no core resource -> safe retry', async () => {
      // Simulate: Mongo = PROVISIONING, Fineract = DOES NOT EXIST
      mockLoan.fineractProvisioningStatus = 'PROVISIONING';
      mockLoan.fineractProvisioningAttemptAt = new Date(Date.now() - 100000); // stale

      fineractService.findLoanByExternalId = jest.fn().mockResolvedValue(null);

      const result = await service.provisionFineractLoan(loanId);
      expect(result.fineractLoanId).toBe('200');
      expect(fineractService.createLoan).toHaveBeenCalledTimes(1);
    });

    it('20. currency mismatch blocked', async () => {
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...mockProduct,
          currency: { code: 'USD' }, // Changed in core!
        },
      ]);
      await expect(service.provisionFineractLoan(loanId)).rejects.toThrow(
        'Core product currency does not match accepted loan currency',
      );
    });
  });
});
