import { applicationConsentFilter } from './application-consent';
import { P2P_CREDIT_BANDS } from '@modules/credit-score/policies/credit-score.policy';
import { toDecimal128 } from '@common/utils/decimal.util';

import { createLoanFixture, loanReviewer } from './loan-test-fixture';
type Fixture = Awaited<ReturnType<typeof createLoanFixture>>;
describe('LoanService review', () => {
  let deps: Fixture['deps'];
  let service: Fixture['service'];
  let userModel: Fixture['userModel'];
  let profileModel: Fixture['profileModel'];
  let fineractService: Fixture['fineractService'];
  let loanModel: Fixture['loanModel'];
  let creditScoreService: Fixture['creditScoreService'];
  beforeEach(async () => {
    ({
      deps,
      service,
      userModel,
      profileModel,
      fineractService,
      loanModel,
      creditScoreService,
    } = await createLoanFixture());
  });
  describe('Phase 08 - Review and Approval', () => {
    it('1. getReviewableLoans returns REVIEW loans regardless of AI state', async () => {
      loanModel.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([
              {
                _id: 'loan-1',
                status: 'APPLICATION',
                applicationStep: 'REVIEW',
              },
            ]),
          }),
        }),
      });

      const res = await service.getReviewableLoans();
      expect(loanModel.find).toHaveBeenCalledWith({
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
        $or: [
          { requiresHumanDecision: true },
          { requiresHumanDecision: { $exists: false } },
        ],
      });
      expect(res).toHaveLength(1);
    });

    it('keeps old funding snapshots after a policy change and applies the new policy to new loans', async () => {
      const policyLookup = jest
        .fn()
        .mockResolvedValueOnce({ fundingDurationDays: 30 })
        .mockResolvedValueOnce({ fundingDurationDays: 45 });
      Object.assign(deps.snapshots, {
        systemSettings: { getFundingPolicy: policyLookup },
      });
      const originalStart = new Date('2026-01-01T00:00:00.000Z');
      const existingLoanSnapshot =
        await deps.snapshots.fundingSnapshotFields(originalStart);
      const existingDeadline = existingLoanSnapshot.fundingExpiresAt.getTime();
      const newLoanSnapshot = await deps.snapshots.fundingSnapshotFields(
        new Date('2026-02-01T00:00:00.000Z'),
      );
      expect(existingLoanSnapshot.fundingDurationDays).toBe(30);
      expect(existingLoanSnapshot.fundingExpiresAt.getTime()).toBe(
        existingDeadline,
      );
      expect(newLoanSnapshot.fundingDurationDays).toBe(45);
      expect(
        newLoanSnapshot.fundingExpiresAt.getTime() -
          newLoanSnapshot.fundingStartedAt.getTime(),
      ).toBe(45 * 24 * 60 * 60 * 1000);
    });

    it('2. approveLoan successfully transitions status directly to FUNDING', async () => {
      loanModel.findOne.mockReturnValueOnce({
        exec: jest.fn().mockResolvedValue({
          applicationSignatureStatus: 'SIGNED',
          decisionMode: 'MANUAL',
          decisionReasons: [],
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
        }),
      });
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'loan-1',
        status: 'FUNDING',
        aiRiskLevel: 'LOW',
        aiScoringStatus: 'COMPLETED',
      });

      const res = await service.approveLoan('loan-1', loanReviewer);

      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        {
          id: 'loan-1',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $and: [applicationConsentFilter],
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        expect.objectContaining({
          $set: expect.objectContaining({
            status: 'FUNDING',
            approvedBy: 'admin-1',
          }),
        }),
        { returnDocument: 'after' },
      );
      expect(res.status).toBe('FUNDING');
      const fundingSnapshot = loanModel.findOneAndUpdate.mock.calls[0][1].$set;
      expect(fundingSnapshot.fundingDurationDays).toBe(30);
      expect(fundingSnapshot.fundingStartedAt).toBeInstanceOf(Date);
      expect(
        fundingSnapshot.fundingExpiresAt.getTime() -
          fundingSnapshot.fundingStartedAt.getTime(),
      ).toBe(30 * 24 * 60 * 60 * 1000);
      expect(fineractService.approveLoan).not.toHaveBeenCalled();
      expect(fineractService.disburseLoan).not.toHaveBeenCalled();
    });

    it('3. rejectLoan successfully transitions status to STOPPED with reason', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'loan-2',
        status: 'STOPPED',
        aiRiskLevel: 'HIGH',
        aiScoringStatus: 'RETRY_REQUIRED',
        aiScoringFailureCode: 'LOAN_AI_INPUT_INCOMPLETE',
      });

      const res = await service.rejectLoan('loan-2', loanReviewer, 'Too risky');

      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        {
          id: 'loan-2',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        expect.objectContaining({
          $set: expect.objectContaining({
            status: 'STOPPED',
            rejectedBy: 'admin-1',
            rejectionReason: 'Too risky',
          }),
        }),
        { returnDocument: 'after' },
      );
      expect(res.status).toBe('STOPPED');
      expect(fineractService.approveLoan).not.toHaveBeenCalled();
      expect(fineractService.disburseLoan).not.toHaveBeenCalled();
    });

    it('allows an authorized staff member to approve a HIGH-risk loan', async () => {
      loanModel.findOne.mockReturnValueOnce({
        exec: jest.fn().mockResolvedValue({
          applicationSignatureStatus: 'SIGNED',
          decisionMode: 'MANUAL',
          decisionReasons: [],
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
        }),
      });
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'loan-high',
        aiRiskLevel: 'HIGH',
        aiScoringStatus: 'COMPLETED',
        borrowerId: 'user-1',
        status: 'FUNDING',
      });

      await expect(
        service.approveLoan('loan-high', loanReviewer),
      ).resolves.toMatchObject({ status: 'FUNDING' });
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        {
          id: 'loan-high',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $and: [applicationConsentFilter],
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        expect.any(Object),
        { returnDocument: 'after' },
      );
    });

    it('allows an authorized staff member to reject when AI is unavailable', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'loan-unavailable',
        aiRiskLevel: null,
        aiScoringFailureCode: 'AI_SCORING_UNAVAILABLE',
        aiScoringStatus: 'RETRY_REQUIRED',
        borrowerId: 'user-1',
        status: 'STOPPED',
      });

      await expect(
        service.rejectLoan(
          'loan-unavailable',
          loanReviewer,
          'Insufficient supporting documents',
        ),
      ).resolves.toMatchObject({ status: 'STOPPED' });
      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        {
          id: 'loan-unavailable',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        expect.any(Object),
        { returnDocument: 'after' },
      );
    });

    it('4. rejectLoan throws BadRequest if reason is missing', async () => {
      await expect(
        service.rejectLoan('loan-2', loanReviewer, '   '),
      ).rejects.toThrow('Rejection reason is required.');
    });

    it('5. approveLoan throws if loan not found (concurrent mod or not eligible)', async () => {
      loanModel.findOne
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue(null),
        })
        .mockReturnValueOnce({
          select: jest.fn().mockReturnValue({
            lean: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue(null),
            }),
          }),
        });
      loanModel.findOneAndUpdate.mockResolvedValueOnce(null);

      await expect(
        service.approveLoan('loan-unknown', loanReviewer),
      ).rejects.toThrow('Loan was not found');
    });

    it('6. summarizes application statuses without changing any loan state', async () => {
      const counts: Record<string, number> = {
        APPLICATION: 5,
        FUNDING: 4,
        FUNDED: 5,
        ACTIVE: 6,
        OVERDUE: 1,
        COMPLETED: 5,
        STOPPED: 2,
      };
      const total = Object.values(counts).reduce(
        (sum, count) => sum + count,
        0,
      );
      loanModel.countDocuments.mockImplementation((filter: any) => ({
        exec: jest
          .fn()
          .mockResolvedValue(
            filter.status ? counts[filter.status] : filter.$and ? 9 : total,
          ),
      }));

      await expect(service.getLoanReviewSummary()).resolves.toEqual({
        total,
        needsHumanReview: 9,
        ...counts,
      });
      expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('7. applies pagination and review filters in Mongo, then maps product details', async () => {
      const paginatedLoans = [
        {
          id: 'loan-page-2',
          borrowerId: 'borrower-1',
          amount: toDecimal128(10_000_000),
          currency: 'VND',
          termMonths: 12,
          purpose: 'Education',
          loanProductId: 99,
          status: 'CREDIT_ASSESSMENT',
          aiScoringStatus: 'COMPLETED',
          aiRiskScore: 23,
          aiRiskLevel: 'LOW',
          createdAt: new Date('2026-08-14T00:00:00.000Z'),
          submittedAt: new Date('2026-08-14T08:00:00.000Z'),
        },
      ];
      const loanQuery = {
        select: jest.fn(),
        sort: jest.fn(),
        skip: jest.fn(),
        limit: jest.fn(),
        lean: jest.fn(),
        exec: jest.fn().mockResolvedValue(paginatedLoans),
      };
      loanQuery.select.mockReturnValue(loanQuery);
      loanQuery.sort.mockReturnValue(loanQuery);
      loanQuery.skip.mockReturnValue(loanQuery);
      loanQuery.limit.mockReturnValue(loanQuery);
      loanQuery.lean.mockReturnValue(loanQuery);
      loanModel.find.mockReturnValue(loanQuery);
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(21),
      });
      userModel.find = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([
              {
                id: 'borrower-1',
                fullName: 'Borrower One',
                status: 'ACTIVE',
                ekycStatus: 'APPROVED',
              },
            ]),
          }),
        }),
      });
      profileModel.find = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest
              .fn()
              .mockResolvedValue([
                { userId: 'borrower-1', creditScore: 650, debtGroup: 1 },
              ]),
          }),
        }),
      });
      fineractService.listLoanProducts.mockResolvedValue([
        { id: 99, name: 'Education Loan' },
      ]);

      jest
        .spyOn(creditScoreService, 'getActiveBands')
        .mockResolvedValue(
          P2P_CREDIT_BANDS.map((band) =>
            band.rating === 'EXCELLENT'
              ? { ...band, minimumScore: 650, maximumScore: 660 }
              : band,
          ),
        );
      const result = await service.getReviewableLoans({
        creditRating: 'EXCELLENT',
        page: 2,
        limit: 10,
        status: 'CREDIT_ASSESSMENT',
        loanProductId: 99,
        aiRiskLevel: 'LOW',
        fromDate: '2026-08-01',
        toDate: '2026-08-15',
      });

      expect(loanModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'CREDIT_ASSESSMENT',
          loanProductId: 99,
          aiRiskLevel: 'LOW',
          aiScoringStatus: 'COMPLETED',
          submittedAt: {
            $gte: new Date('2026-08-01'),
            $lt: new Date('2026-08-16'),
          },
        }),
      );
      expect(profileModel.find).toHaveBeenCalledWith({
        creditScore: { $gte: 650, $lte: 660 },
      });
      expect(loanModel.countDocuments).toHaveBeenCalledWith(
        expect.objectContaining({ borrowerId: { $in: ['borrower-1'] } }),
      );
      expect(loanModel.find).toHaveBeenCalledWith(
        expect.objectContaining({ borrowerId: { $in: ['borrower-1'] } }),
      );
      expect(loanQuery.skip).toHaveBeenCalledWith(10);
      expect(loanQuery.limit).toHaveBeenCalledWith(10);
      expect(result).toMatchObject({
        page: 2,
        limit: 10,
        total: 21,
        totalPages: 3,
        items: [
          expect.objectContaining({
            id: 'loan-page-2',
            product: { id: 99, name: 'Education Loan' },
          }),
        ],
      });
    });

    it('returns FUNDING loans when the Admin requests the all-lifecycle scope', async () => {
      const query = {
        select: jest.fn(),
        sort: jest.fn(),
        skip: jest.fn(),
        limit: jest.fn(),
        lean: jest.fn(),
        exec: jest.fn().mockResolvedValue([
          {
            id: 'loan-funding-1',
            amount: toDecimal128(10_000_000),
            fundedAmount: toDecimal128(2_000_000),
            termMonths: 12,
            loanProductId: 99,
            status: 'FUNDING',
          },
          {
            id: 'loan-assessment-retry',
            status: 'CREDIT_ASSESSMENT',
            aiScoringStatus: 'RETRY_REQUIRED',
            aiRiskLevel: 'LOW',
            aiRiskScore: 23,
            aiProbabilityOfDefault: 0.03,
          },
        ]),
      };
      query.select.mockReturnValue(query);
      query.sort.mockReturnValue(query);
      query.skip.mockReturnValue(query);
      query.limit.mockReturnValue(query);
      query.lean.mockReturnValue(query);
      loanModel.find.mockReturnValue(query);
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });
      fineractService.listLoanProducts.mockResolvedValue([]);

      const result: any = await service.getReviewableLoans({
        page: 1,
        limit: 20,
        reviewScope: 'ALL',
      });

      expect(loanModel.find).toHaveBeenCalledWith({});
      expect(result.items).toEqual([
        expect.objectContaining({ id: 'loan-funding-1', status: 'FUNDING' }),
        expect.objectContaining({
          id: 'loan-assessment-retry',
          aiScoringStatus: 'RETRY_REQUIRED',
          aiRiskLevel: null,
          aiRiskScore: null,
          aiProbabilityOfDefault: null,
        }),
      ]);
    });

    it('filters the completed group before counting and paginating staff loans', async () => {
      const query = {
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      };
      loanModel.find.mockReturnValue(query);
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(21),
      });
      fineractService.listLoanProducts.mockResolvedValue([]);

      const result = await service.getReviewableLoans({
        page: 2,
        limit: 10,
        reviewScope: 'ALL',
        statusGroup: 'COMPLETED',
        aiRiskLevel: 'LOW',
      });

      const filter = {
        aiRiskLevel: 'LOW',
        aiScoringStatus: 'COMPLETED',
        $and: [{ status: { $in: ['COMPLETED'] } }],
      };
      expect(loanModel.find).toHaveBeenCalledWith(filter);
      expect(loanModel.countDocuments).toHaveBeenCalledWith(filter);
      expect(query.skip).toHaveBeenCalledWith(10);
      expect(query.limit).toHaveBeenCalledWith(10);
      expect(result).toMatchObject({ total: 21, totalPages: 3 });
    });

    it('keeps the needs-review scope limited to pending human decisions', async () => {
      const query = {
        select: jest.fn(),
        sort: jest.fn(),
        skip: jest.fn(),
        limit: jest.fn(),
        lean: jest.fn(),
        exec: jest.fn().mockResolvedValue([]),
      };
      query.select.mockReturnValue(query);
      query.sort.mockReturnValue(query);
      query.skip.mockReturnValue(query);
      query.limit.mockReturnValue(query);
      query.lean.mockReturnValue(query);
      loanModel.find.mockReturnValue(query);
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(0),
      });
      fineractService.listLoanProducts.mockResolvedValue([]);

      await service.getReviewableLoans({
        page: 1,
        limit: 20,
        reviewScope: 'NEEDS_REVIEW',
      });

      const filter = loanModel.find.mock.calls[0][0];
      expect(filter.$and).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            $or: expect.arrayContaining([{ requiresHumanDecision: true }]),
          }),
          expect.objectContaining({
            $or: expect.arrayContaining([{ decisionOutcome: 'PENDING' }]),
          }),
        ]),
      );
      expect(filter).not.toHaveProperty('status', 'FUNDING');
    });
  });
});
