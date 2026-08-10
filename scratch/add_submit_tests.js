const fs = require('fs');
const path = 'backend/src/modules/loan/loan.service.spec.ts';
let content = fs.readFileSync(path, 'utf8');

const submitTests = `
  describe('submitLoan', () => {
    let checkEligibilitySpy: jest.SpyInstance;
    let findOneLoanSpy: jest.SpyInstance;
    let findOneAndUpdateLoanSpy: jest.SpyInstance;

    beforeEach(() => {
      checkEligibilitySpy = jest.spyOn(service, 'checkEligibility');
      findOneLoanSpy = jest.spyOn(loanModel, 'findOne');
      findOneAndUpdateLoanSpy = jest.spyOn(loanModel, 'findOneAndUpdate');
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should submit a valid draft successfully', async () => {
      checkEligibilitySpy.mockResolvedValue({ eligible: true, reasons: [] });
      findOneLoanSpy.mockReturnValue({
        _id: 'draftId',
        borrowerId: 'borrowerId',
        status: 'DRAFT',
        loanProductId: 1,
        amount: { toString: () => '10000' },
        termMonths: 12,
        expectedNumberOfRepayments: 12,
        receivingAccountId: 'acc1',
      });
      mockFineractService.findClient.mockResolvedValue({ id: 'fineractClient1' });
      mockFineractService.listLoanProducts.mockResolvedValue([
        { 
          id: 1, 
          status: 'loanProduct.active', 
          interestRatePerPeriod: 1.5, 
          repaymentEvery: 1, 
          repaymentFrequencyType: { id: 2, code: 'months' },
          interestRateFrequencyType: { id: 2, code: 'months' },
          amortizationType: { id: 1, code: 'equal' },
          interestType: { id: 0, code: 'flat' }
        }
      ]);
      mockFineractService.verifySavingsAccountOwnership.mockResolvedValue(true);
      mockFineractService.calculateLoanSchedule.mockResolvedValue({
        totalRepaymentExpected: 11800,
        periods: []
      });
      findOneAndUpdateLoanSpy.mockResolvedValue({
        _id: 'draftId',
        status: 'SUBMITTED'
      });

      const result = await service.submitLoan('borrowerId', 'draftId', { expectedTotalRepayment: 11800 });
      expect(result.status).toBe('SUBMITTED');
      expect(findOneAndUpdateLoanSpy).toHaveBeenCalledWith(
        { _id: 'draftId', status: 'DRAFT', borrowerId: 'borrowerId' },
        expect.objectContaining({ $set: expect.objectContaining({ status: 'SUBMITTED' }) }),
        { new: true }
      );
    });

    it('should fail if eligibility changed', async () => {
      checkEligibilitySpy.mockResolvedValue({ eligible: false, reasons: ['CREDIT_SCORE_TOO_LOW'] });
      await expect(service.submitLoan('borrowerId', 'draftId', { expectedTotalRepayment: 1000 })).rejects.toThrow('Borrower is no longer eligible');
    });

    it('should fail if preview is stale', async () => {
      checkEligibilitySpy.mockResolvedValue({ eligible: true, reasons: [] });
      findOneLoanSpy.mockReturnValue({
        _id: 'draftId',
        borrowerId: 'borrowerId',
        status: 'DRAFT',
        loanProductId: 1,
        amount: { toString: () => '10000' },
        termMonths: 12,
        expectedNumberOfRepayments: 12
      });
      mockFineractService.findClient.mockResolvedValue({ id: 'fineractClient1' });
      mockFineractService.listLoanProducts.mockResolvedValue([
        { 
          id: 1, 
          status: 'loanProduct.active', 
          interestRatePerPeriod: 1.5, 
          repaymentEvery: 1, 
          repaymentFrequencyType: { id: 2, code: 'months' }
        }
      ]);
      mockFineractService.calculateLoanSchedule.mockResolvedValue({
        totalRepaymentExpected: 12000,
        periods: []
      });

      await expect(service.submitLoan('borrowerId', 'draftId', { expectedTotalRepayment: 11800 })).rejects.toThrow('Loan product terms have changed');
    });

    it('should prevent double submission (not found/updated)', async () => {
      checkEligibilitySpy.mockResolvedValue({ eligible: true, reasons: [] });
      findOneLoanSpy.mockReturnValue({
        _id: 'draftId',
        borrowerId: 'borrowerId',
        status: 'DRAFT',
        loanProductId: 1,
        amount: { toString: () => '10000' },
        termMonths: 12,
        expectedNumberOfRepayments: 12
      });
      mockFineractService.findClient.mockResolvedValue({ id: 'fineractClient1' });
      mockFineractService.listLoanProducts.mockResolvedValue([
        { 
          id: 1, 
          status: 'loanProduct.active', 
          interestRatePerPeriod: 1.5, 
          repaymentEvery: 1, 
          repaymentFrequencyType: { id: 2, code: 'months' }
        }
      ]);
      mockFineractService.calculateLoanSchedule.mockResolvedValue({
        totalRepaymentExpected: 11800,
        periods: []
      });
      findOneAndUpdateLoanSpy.mockResolvedValue(null);

      await expect(service.submitLoan('borrowerId', 'draftId', { expectedTotalRepayment: 11800 })).rejects.toThrow('Failed to submit loan. It may have already been submitted.');
    });
  });
`;

let index = content.lastIndexOf('});');
content = content.substring(0, index) + submitTests + content.substring(index);
fs.writeFileSync(path, content);
