import { toDecimal128 } from '@common/utils/decimal.util';
import { AppException } from '@common/exceptions/app.exception';
import { Types } from 'mongoose';

import {
  createLoanFixture,
  baseUser,
  baseProfile,
  sampleFineractProduct,
} from './loan-test-fixture';
type Fixture = Awaited<ReturnType<typeof createLoanFixture>>;
describe('LoanService funding', () => {
  let deps: Fixture['deps'];
  let service: Fixture['service'];
  let userModel: Fixture['userModel'];
  let profileModel: Fixture['profileModel'];
  let fineractService: Fixture['fineractService'];
  let loanModel: Fixture['loanModel'];
  let contractModel: Fixture['contractModel'];
  let auditLogsModel: Fixture['auditLogsModel'];
  beforeEach(async () => {
    ({
      deps,
      service,
      userModel,
      profileModel,
      fineractService,
      loanModel,
      contractModel,
      auditLogsModel,
    } = await createLoanFixture());
  });
  describe('Funding lifecycle identifier ownership', () => {
    const publicLoanId = 'b4e37a93-9ec5-40e3-9f51-c21fb38a0269';

    it('opens funding by public Loan.id while keeping Mongo _id internal', async () => {
      const mongoLoanId = new Types.ObjectId();
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: mongoLoanId,
        id: publicLoanId,
        status: 'FUNDING',
        fundedAmount: toDecimal128(0),
      });

      const result = await service.openFunding(publicLoanId, 'staff-1');

      expect(result.status).toBe('FUNDING');
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        { id: publicLoanId, status: 'FUNDING', fundingStartedAt: null },
        {
          $set: expect.objectContaining({
            status: 'FUNDING',
            fundedAmount: toDecimal128(0),
            fundingDurationDays: 30,
            fundingStartedAt: expect.any(Date),
            fundingExpiresAt: expect.any(Date),
          }),
        },
        { returnDocument: 'after' },
      );
      expect(auditLogsModel.create).toHaveBeenCalledWith({
        action: 'LOAN_FUNDING_OPENED',
        actorUserId: 'staff-1',
        result: 'SUCCESS',
        targetId: publicLoanId,
        targetType: 'LOAN',
      });
    });

    it('returns a domain error for an unknown public Loan.id without an ObjectId cast', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce(null);

      await expect(
        service.openFunding(publicLoanId, 'staff-1'),
      ).rejects.toThrow(AppException);
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        { id: publicLoanId, status: 'FUNDING', fundingStartedAt: null },
        expect.any(Object),
        { returnDocument: 'after' },
      );
      expect(auditLogsModel.create).not.toHaveBeenCalled();
    });

    it('keeps the APPROVED lifecycle guard on repeated funding requests', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce(null);

      await expect(
        service.openFunding(publicLoanId, 'staff-1'),
      ).rejects.toThrow(AppException);
    });

    it('exposes the public Loan.id in the investor marketplace without Mongo _id', async () => {
      const marketplaceQuery = {
        select: jest.fn(),
        sort: jest.fn(),
        lean: jest.fn(),
        exec: jest.fn().mockResolvedValue([
          {
            _id: new Types.ObjectId(),
            id: publicLoanId,
            amount: toDecimal128(1000000),
            fundedAmount: toDecimal128(250000),
          },
        ]),
      };
      marketplaceQuery.select.mockReturnValue(marketplaceQuery);
      marketplaceQuery.sort.mockReturnValue(marketplaceQuery);
      marketplaceQuery.lean.mockReturnValue(marketplaceQuery);
      loanModel.find.mockReturnValue(marketplaceQuery);

      const [marketplaceLoan] = await service.marketplace();

      expect(marketplaceQuery.select).toHaveBeenCalledWith(
        expect.stringContaining('id'),
      );
      expect(marketplaceLoan.id).toBe(publicLoanId);
      expect(marketplaceLoan).not.toHaveProperty('_id');
    });
  });

  describe('previewRepayment', () => {
    it('calculates a stateless preview without creating a Mongo Loan', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 706 });
      fineractService.findClient = jest
        .fn()
        .mockResolvedValue({ id: '42', externalId: 'user-1' });
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...sampleFineractProduct,
          interestType: {
            id: 0,
            code: 'interestType.declining.balance',
            value: 'Declining Balance',
          },
        },
      ]);
      fineractService.calculateLoanSchedule.mockResolvedValue({
        totalPrincipalExpected: 10_000_000,
        totalInterestCharged: 1_000_000,
        totalRepaymentExpected: 11_000_000,
        periods: [
          {
            period: 1,
            dueDate: [2027, 1, 20],
            principalDue: 800_000,
            interestDue: 150_000,
            totalDueForPeriod: 950_000,
          },
        ],
      });

      const preview = await service.previewRepaymentFromInput('user-1', {
        loanProductId: 99,
        amount: 10_000_000,
        termMonths: 12,
        requestedInterestRate: 1.5,
        purpose: 'Education',
      });

      expect(preview.draftId).toBeNull();
      expect(preview.overduePreview?.installments[0].charges[0]).toMatchObject({
        daysLate: 1,
        overduePrincipalInterest: 591,
        lateInterestOnUnpaidInterest: 41,
      });
      expect(preview.installments[0].total).toBe(950_000);
      expect(fineractService.calculateLoanSchedule).toHaveBeenCalledWith(
        expect.objectContaining({
          clientId: 42,
          productId: 99,
          amortizationType: 0,
          interestType: 0,
          principal: 10_000_000,
        }),
      );
      expect(loanModel.findOne).not.toHaveBeenCalled();
      expect(loanModel.create).not.toHaveBeenCalled();
    });

    it('resolves the Fineract client and includes its clientId in schedule requests', async () => {
      loanModel.findOne.mockResolvedValue({
        id: '682b84e8-7ca1-4313-ba05-8be42550f719',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        loanProductId: 1,
        amount: toDecimal128(10_000_000),
        annualInterestRate: toDecimal128(18),
        acceptedInterestRatePerPeriod: toDecimal128(1.5),
        termMonths: 12,
        expectedNumberOfRepayments: 12,
        expectedDisbursementDate: new Date('2026-08-12'),
      });
      fineractService.findClient = jest
        .fn()
        .mockResolvedValue({ id: '42', externalId: 'user-1' });
      fineractService.listLoanProducts.mockResolvedValue([
        { ...sampleFineractProduct, id: 1 },
      ]);
      fineractService.calculateLoanSchedule.mockResolvedValue({
        totalPrincipalExpected: 10_000_000,
        totalInterestCharged: 1_000_000,
        totalRepaymentExpected: 11_000_000,
        periods: [],
      });

      const preview = await service.previewRepayment(
        'user-1',
        '682b84e8-7ca1-4313-ba05-8be42550f719',
      );

      expect(preview.draftId).toBe('682b84e8-7ca1-4313-ba05-8be42550f719');
      expect(fineractService.findClient).toHaveBeenCalledWith('user-1');
      expect(
        fineractService.calculateLoanSchedule.mock.calls[0][0].clientId,
      ).toBe(42);
    });

    it('calculates platform fee from policy and keeps it outside scheduled repayments', async () => {
      loanModel.findOne.mockResolvedValue({
        id: 'fee-preview',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        loanProductId: 1,
        amount: toDecimal128(10_000_000),
        annualInterestRate: toDecimal128(18),
        acceptedInterestRatePerPeriod: toDecimal128(1.5),
        termMonths: 12,
        expectedNumberOfRepayments: 12,
        expectedDisbursementDate: new Date('2026-08-12'),
      });
      fineractService.findClient = jest
        .fn()
        .mockResolvedValue({ id: '42', externalId: 'user-1' });
      fineractService.listLoanProducts.mockResolvedValue([
        {
          ...sampleFineractProduct,
          id: 1,
          charges: [
            {
              id: 7,
              name: 'P2P Platform Service Fee',
              amount: 1,
              penalty: false,
              chargeTimeType: { id: 1, code: 'chargeTimeType.disbursement' },
              chargeCalculationType: {
                id: 2,
                code: 'chargeCalculationType.percent.of.amount',
              },
            },
          ],
        },
      ]);
      fineractService.calculateLoanSchedule.mockResolvedValue({
        totalPrincipalExpected: 10_000_000,
        totalInterestCharged: 1_000_000,
        totalFeeChargesCharged: 100_000,
        totalRepaymentExpected: 11_100_000,
        periods: [],
      });

      const preview = await service.previewRepayment('user-1', 'fee-preview');
      const request = fineractService.calculateLoanSchedule.mock.calls[0][0];

      expect(request.charges ?? []).toEqual([]);
      expect(preview.platformFee).toBe(120_000);
      expect(preview.netDisbursementAmount).toBe(9_880_000);
      expect(preview.totalFees).toBe(220_000);
      expect(preview.totalCost).toBe(1_220_000);
      expect(preview.totalRepayment).toBe(11_100_000);
      expect(preview.totalRepayment).not.toBe(11_220_000);

      fineractService.calculateLoanSchedule.mockResolvedValue({
        totalPrincipalExpected: 10_000_000,
        totalInterestCharged: 1_000_000,
        totalFeeChargesCharged: 200_000,
        totalRepaymentExpected: 11_200_000,
        periods: [],
      });
      const changedPreview = await service.previewRepayment(
        'user-1',
        'fee-preview',
      );
      expect(changedPreview.previewFingerprint).not.toBe(
        preview.previewFingerprint,
      );
    });

    it('uses identical canonical schedule input for preview and submit', async () => {
      const loan = {
        id: 'canonical-schedule',
        _id: 'canonical-schedule',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        applicationSignatureStatus: 'SIGNED',
        currentApplicationContractId: 'application-contract-v1',
        currentApplicationContractVersion: 1,
        signedApplicationContractHash: 'application-contract-hash',
        loanIntent: 'PERSONAL',
        loanProductId: 1,
        amount: toDecimal128(10_000_000),
        annualInterestRate: toDecimal128(18),
        acceptedInterestRatePerPeriod: toDecimal128(1.5),
        termMonths: 12,
        expectedNumberOfRepayments: 12,
        expectedDisbursementDate: new Date('2026-08-12'),
      } as any;
      const product = {
        ...sampleFineractProduct,
        id: 1,
        transactionProcessingStrategyCode: 'mifos-standard-strategy',
      };
      const schedule = {
        totalPrincipalExpected: 10_000_000,
        totalInterestCharged: 1_000_000,
        totalRepaymentExpected: 11_000_000,
        periods: [],
      };

      loanModel.findOne.mockResolvedValue(loan);
      fineractService.findClient = jest.fn().mockResolvedValue({ id: '42' });
      fineractService.listLoanProducts.mockResolvedValue([product]);
      fineractService.calculateLoanSchedule.mockResolvedValue(schedule);
      const preview = await service.previewRepayment(
        'user-1',
        'canonical-schedule',
      );
      loan.acceptedRepaymentPreview = preview;

      loan.applicationSignatureStatus = 'SIGNED';
      loan.currentApplicationContractId = 'application-contract-v1';
      loan.currentApplicationContractVersion = 1;
      loan.signedApplicationContractHash = 'application-contract-hash';
      contractModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          documentHash: 'application-contract-hash',
          previewFingerprint: preview.previewFingerprint,
          termsSnapshot: {
            amount: 10_000_000,
            annualInterestRate: 18,
            termMonths: 12,
            platformFeeSnapshot: preview.platformFeeSnapshot,
            earlySettlementPolicy: preview.earlySettlementPolicy,
          },
          version: 1,
        }),
      });

      jest.spyOn(deps.eligibility, 'checkEligibility').mockResolvedValue({
        eligible: true,
        reasons: [],
      });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 706 });
      loanModel.findOneAndUpdate.mockResolvedValue({
        ...loan,
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
        submittedAt: new Date(),
      });
      jest
        .spyOn(deps.recovery, 'executeAiScoring')
        .mockResolvedValue(undefined);

      await service.submitLoan('user-1', 'canonical-schedule', {
        previewFingerprint: preview.previewFingerprint,
      });

      const calls = fineractService.calculateLoanSchedule.mock.calls;
      expect(calls).toHaveLength(2);
      expect(calls[0][0]).toEqual(calls[1][0]);
      expect(calls[0][0]).toEqual(
        expect.objectContaining({
          clientId: 42,
          transactionProcessingStrategyCode: 'mifos-standard-strategy',
          interestRateFrequencyType: 2,
          interestRatePerPeriod: 1.5,
          expectedDisbursementDate: '2026-08-12',
        }),
      );
    });
  });
});
