import { applicationConsentFilter } from './application-consent';
import { createLoanFixture, loanReviewer } from './loan-test-fixture';
type Fixture = Awaited<ReturnType<typeof createLoanFixture>>;
describe('LoanService scoring', () => {
  let deps: Fixture['deps'];
  let service: Fixture['service'];
  let userModel: Fixture['userModel'];
  let profileModel: Fixture['profileModel'];
  let loanModel: Fixture['loanModel'];
  let creditScoringPort: Fixture['creditScoringPort'];
  let auditLogsModel: Fixture['auditLogsModel'];
  let notificationService: Fixture['notificationService'];
  beforeEach(async () => {
    ({
      deps,
      service,
      userModel,
      profileModel,
      loanModel,
      creditScoringPort,
      auditLogsModel,
      notificationService,
    } = await createLoanFixture());
  });
  describe('executeAiScoring', () => {
    const riskReadyProfile = {
      creditScore: 500,
      employmentLengthYears: 3,
      homeOwnership: 'RENT',
      monthlyIncome: 10_000_000,
      userId: 'user-1',
    };

    function mockRiskInputSources(profile: any = riskReadyProfile) {
      profileModel.findOne.mockReturnValue({
        lean: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(profile) }),
      });
      userModel.findOne.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest
              .fn()
              .mockResolvedValue({ dateOfBirth: new Date('1990-01-01') }),
          }),
        }),
      });
    }

    it('persists per-loan AI output without changing the borrower P2P credit score', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'mongo-loan-1',
        id: 'loan-public-1',
        borrowerId: 'user-1',
        status: 'CREDIT_ASSESSMENT',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'EDUCATION',
      });
      mockRiskInputSources();
      creditScoringPort.scoreLoan.mockResolvedValueOnce({
        score: 450,
        probabilityOfDefault: 0.08,
        predictedStatus: 0,
        recommendation: 'Continue the standard staff review.',
        riskLevel: 'LOW',
        modelVersion: 'xgboost-credit-risk-v1',
      });

      await service.executeAiScoring('mongo-loan-1');

      expect(creditScoringPort.scoreLoan).toHaveBeenCalledWith(
        'loan-public-1',
        {
          personAge: expect.any(Number),
          personIncomeMonthlyVnd: 10_000_000,
          personHomeOwnership: 'RENT',
          personEmploymentLengthYears: 3,
          loanIntent: 'EDUCATION',
          loanAmountVnd: 10_000_000,
          loanAnnualInterestRate: 18,
          loanPercentIncome: 10_000_000 / 120_000_000,
          priorDefaultOnFile: 'N',
          creditHistoryLengthYears: 2,
        },
      );
      expect(loanModel.findByIdAndUpdate).toHaveBeenCalledWith('mongo-loan-1', {
        $set: expect.objectContaining({
          aiPredictedStatus: 0,
          aiProbabilityOfDefault: 0.08,
          aiRecommendation: 'Continue the standard staff review.',
          aiRiskLevel: 'LOW',
          aiRiskScore: 450,
          aiModelVersion: 'xgboost-credit-risk-v1',
          aiScoredAt: expect.any(Date),
          aiScoringFailureCode: null,
          aiScoringMissingInputs: [],
          aiScoringStatus: 'COMPLETED',
          aiInputHash: expect.any(String),
          aiInputSnapshot: expect.objectContaining({
            policyVersion: 'loan-risk-input-v2',
            features: expect.objectContaining({
              cb_person_default_on_file: {
                value: 'N',
                source: 'SYSTEM_ASSUMPTION',
              },
              cb_person_cred_hist_length: {
                value: 2,
                source: 'MODEL_MINIMUM_FALLBACK',
              },
            }),
          }),
        }),
      });
      expect(profileModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('always sends N for the default feature even when a legacy profile says true', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'mongo-loan-legacy-default',
        id: 'loan-public-legacy-default',
        borrowerId: 'user-1',
        status: 'CREDIT_ASSESSMENT',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'PERSONAL',
      });
      mockRiskInputSources({ ...riskReadyProfile, hasPriorDefault: true });
      creditScoringPort.scoreLoan.mockResolvedValueOnce({
        score: 450,
        probabilityOfDefault: 0.08,
        predictedStatus: 0,
        recommendation: 'Continue the standard staff review.',
        riskLevel: 'LOW',
        modelVersion: 'xgboost-credit-risk-v1',
      });

      await service.executeAiScoring('mongo-loan-legacy-default');

      expect(creditScoringPort.scoreLoan).toHaveBeenCalledWith(
        'loan-public-legacy-default',
        expect.objectContaining({ priorDefaultOnFile: 'N' }),
      );
      const completed = loanModel.findByIdAndUpdate.mock.calls[0][1].$set;
      expect(
        completed.aiInputSnapshot.features.cb_person_default_on_file,
      ).toEqual({
        value: 'N',
        source: 'SYSTEM_ASSUMPTION',
      });
    });

    it('does not auto-approve an application above the configured threshold', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'mongo-loan-2',
        id: 'loan-public-2',
        borrowerId: 'user-1',
        status: 'CREDIT_ASSESSMENT',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'MEDICAL',
      });
      mockRiskInputSources();
      creditScoringPort.scoreLoan.mockResolvedValueOnce({
        score: 320,
        probabilityOfDefault: 0.92,
        predictedStatus: 1,
        recommendation: 'Perform enhanced staff review.',
        riskLevel: 'HIGH',
        modelVersion: 'xgboost-credit-risk-v1',
      });

      await service.executeAiScoring('mongo-loan-2');

      expect(loanModel.findByIdAndUpdate).toHaveBeenCalledWith(
        'mongo-loan-2',
        expect.objectContaining({
          $set: expect.not.objectContaining({ status: expect.anything() }),
        }),
      );
    });

    it('auto-approves a low-risk application using the configured threshold', async () => {
      const scoredLoan = {
        _id: 'mongo-loan-auto-approved',
        id: 'loan-public-auto-approved',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'PERSONAL',
        applicationSignatureStatus: 'SIGNED',
      };
      loanModel.findOneAndUpdate
        .mockResolvedValueOnce(scoredLoan)
        .mockResolvedValueOnce({ ...scoredLoan, status: 'FUNDING' });
      loanModel.findById = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(scoredLoan),
          }),
        }),
      });
      userModel.findOne.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue({
              enabled: true,
              ekycStatus: 'APPROVED',
              status: 'ACTIVE',
            }),
          }),
        }),
      });
      mockRiskInputSources();
      userModel.findOne
        .mockReturnValueOnce({
          select: jest.fn().mockReturnValue({
            lean: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue({
                dateOfBirth: new Date('1990-01-01'),
              }),
            }),
          }),
        })
        .mockReturnValueOnce({
          select: jest.fn().mockReturnValue({
            lean: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue({
                enabled: true,
                ekycStatus: 'APPROVED',
                status: 'ACTIVE',
              }),
            }),
          }),
        });
      creditScoringPort.scoreLoan.mockResolvedValueOnce({
        score: 470,
        probabilityOfDefault: 0.14,
        predictedStatus: 0,
        recommendation: 'Continue the standard staff review.',
        riskLevel: 'LOW',
        modelVersion: 'xgboost-credit-risk-v1',
      });
      Object.assign(deps.approval, {
        systemSettings: {
          getLoanRiskPolicy: jest.fn().mockResolvedValue({
            autoApprovalEnabled: true,
            autoApprovalThreshold: 0.15,
            assistedReviewThreshold: 0.25,
            maxAutoApprovalAmount: null,
            policyVersion: 'test-policy-v1',
          }),
        },
      });

      await service.executeAiScoring('mongo-loan-auto-approved');

      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        {
          _id: 'mongo-loan-auto-approved',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        {
          $set: expect.objectContaining({
            status: 'FUNDING',
            approvedBy: 'system:auto-approval',
            approvedAt: expect.any(Date),
            decisionMode: 'AUTO',
            decisionOutcome: 'APPROVED',
          }),
        },
        { returnDocument: 'after' },
      );
      expect(auditLogsModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LOAN_AUTO_APPROVED',
          metadata: expect.objectContaining({
            probabilityOfDefault: 0.14,
            autoApprovalThreshold: 0.15,
          }),
        }),
      );
      expect(notificationService.create).toHaveBeenCalledWith(
        'user-1',
        expect.any(String),
        expect.any(String),
      );
    });

    it('fails closed to manual review when the decision policy is unavailable', async () => {
      const scoredLoan = {
        _id: 'mongo-loan-policy-failure',
        id: 'loan-public-policy-failure',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'PERSONAL',
        applicationSignatureStatus: 'SIGNED',
      };
      loanModel.findOneAndUpdate
        .mockResolvedValueOnce(scoredLoan)
        .mockResolvedValueOnce({ ...scoredLoan, requiresHumanDecision: true });
      mockRiskInputSources();
      creditScoringPort.scoreLoan.mockResolvedValueOnce({
        score: 470,
        probabilityOfDefault: 0.14,
        predictedStatus: 0,
        recommendation: 'Continue the standard staff review.',
        riskLevel: 'LOW',
        modelVersion: 'xgboost-credit-risk-v1',
      });
      Object.assign(deps.approval, {
        systemSettings: {
          getLoanRiskPolicy: jest
            .fn()
            .mockRejectedValue(new Error('settings database unavailable')),
        },
      });

      await service.executeAiScoring('mongo-loan-policy-failure');

      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        {
          _id: 'mongo-loan-policy-failure',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        {
          $set: {
            decisionMode: 'MANUAL',
            decisionOutcome: 'PENDING',
            decisionSource: 'SYSTEM_POLICY',
            decisionReasons: ['DECISION_POLICY_UNAVAILABLE'],
            requiresHumanDecision: true,
          },
        },
        { returnDocument: 'after' },
      );
      expect(notificationService.create).toHaveBeenCalledWith(
        'user-1',
        expect.any(String),
        expect.any(String),
      );
    });

    it('saves a threshold without approving previously scored loans', async () => {
      const candidate = {
        _id: 'mongo-loan-existing',
        id: 'loan-existing',
        borrowerId: 'user-1',
        aiProbabilityOfDefault: 0.17,
      };
      loanModel.find.mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([candidate]),
          }),
        }),
      });
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        ...candidate,
        status: 'FUNDING',
      });
      Object.assign(deps.approval, {
        systemSettings: {
          saveSection: jest.fn().mockResolvedValue({
            section: 'loan-risk',
            value: { autoApprovalThreshold: 0.25 },
          }),
          getAutoApprovalThreshold: jest.fn().mockResolvedValue(0.25),
        },
      });

      const result = await service.saveAutoApprovalSettings(
        { autoApprovalThreshold: 0.25 },
        'admin-1',
      );

      expect(result.autoApprovedCount).toBe(0);
      expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
      expect(auditLogsModel.create).not.toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LOAN_AUTO_APPROVED',
          targetId: 'loan-existing',
          metadata: expect.objectContaining({
            source: 'AUTO_APPROVAL_THRESHOLD_UPDATED',
          }),
        }),
      );
    });

    describe('explicit batch approval', () => {
      const policy = {
        autoApprovalEnabled: true,
        autoApprovalThreshold: 0.25,
        assistedReviewThreshold: null,
        maxAutoApprovalAmount: 40_000_000,
        policyVersion: 'version-1',
      };
      const candidate = {
        _id: 'storage-1',
        id: 'loan-1',
        referenceCode: 'LN001',
        amount: 20_000_000,
        aiProbabilityOfDefault: 0.03,
      };

      beforeEach(() => {
        Object.assign(deps.approval, {
          systemSettings: {
            getLoanRiskPolicy: jest.fn().mockResolvedValue(policy),
          },
        });
        userModel.collection = { name: 'users' };
        loanModel.aggregate = jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([candidate]),
        });
      });

      it('previews signed and scored loans below the saved threshold without approving them', async () => {
        const result = await service.previewAutoApprovalBatch();

        expect(result).toEqual({
          policy,
          hasMore: false,
          loans: [
            {
              id: 'loan-1',
              referenceCode: 'LN001',
              amount: 20_000_000,
              probabilityOfDefault: 0.03,
            },
          ],
        });
        const pipeline = loanModel.aggregate.mock.calls[0][0];
        expect(pipeline[0].$match).toEqual({
          status: 'APPLICATION',
          applicationStep: { $in: ['RECEIVED', 'REVIEW'] },
          $and: [applicationConsentFilter],
          aiScoringStatus: 'COMPLETED',
          aiProbabilityOfDefault: { $gte: 0, $lt: 0.25 },
          decisionOutcome: { $in: ['PENDING', null] },
          amount: { $lte: 40_000_000 },
        });
        expect(pipeline[1].$lookup.pipeline[0].$match).toEqual({
          status: 'ACTIVE',
          ekycStatus: 'APPROVED',
          enabled: { $ne: false },
        });
        expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
      });

      it.each(['RECEIVED', 'REVIEW'] as const)(
        'opens funding from APPLICATION/%s only for confirmed loans and records the admin',
        async (applicationStep) => {
          loanModel.findById = jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({
              ...candidate,
              borrowerId: 'borrower-1',
              status: 'APPLICATION',
              applicationStep,
              applicationSignatureStatus: 'SIGNED',
            }),
          });
          userModel.exec.mockResolvedValue({
            status: 'ACTIVE',
            ekycStatus: 'APPROVED',
          });
          loanModel.findOneAndUpdate.mockResolvedValue({
            status: 'FUNDING',
            borrowerId: 'borrower-1',
          });

          const result = await service.approveBatchByPolicy(
            ['loan-1', 'no-longer-eligible'],
            'version-1',
            'admin-1',
          );

          expect(result).toEqual({
            approvedIds: ['loan-1'],
            skippedIds: ['no-longer-eligible'],
            failedIds: [],
          });
          expect(loanModel.aggregate.mock.calls[0][0][0].$match.id).toEqual({
            $in: ['loan-1', 'no-longer-eligible'],
          });
          expect(loanModel.findOneAndUpdate).toHaveBeenCalledTimes(1);
          expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
              _id: 'storage-1',
              status: 'APPLICATION',
              applicationStep,
              aiScoringStatus: 'COMPLETED',
              aiProbabilityOfDefault: 0.03,
            }),
            {
              $set: expect.objectContaining({
                status: 'FUNDING',
                applicationStep: null,
                decisionOutcome: 'APPROVED',
              }),
            },
            { returnDocument: 'after' },
          );
          expect(auditLogsModel.create).toHaveBeenCalledWith(
            expect.objectContaining({
              action: 'LOAN_AUTO_APPROVED',
              actorUserId: 'admin-1',
              targetId: 'loan-1',
            }),
          );
        },
      );

      it('requires a new preview when the approval policy changes', async () => {
        await expect(
          service.approveBatchByPolicy(['loan-1'], 'old-version', 'admin-1'),
        ).rejects.toThrow();
        expect(loanModel.aggregate).not.toHaveBeenCalled();
        expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
      });
    });

    it('marks an incomplete real-data mapping retryable without calling the model', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'mongo-loan-3',
        id: 'loan-public-3',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: null,
      });
      mockRiskInputSources({ creditScore: 500, userId: 'user-1' });

      await service.executeAiScoring('mongo-loan-3');

      expect(creditScoringPort.scoreLoan).not.toHaveBeenCalled();
      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        {
          _id: 'mongo-loan-3',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        {
          $set: expect.objectContaining({
            aiScoringFailureCode: 'LOAN_AI_INPUT_INCOMPLETE',
            aiScoringStatus: 'RETRY_REQUIRED',
            aiScoringMissingInputs: expect.arrayContaining([
              expect.objectContaining({
                field: 'person_income',
                issue: 'missing',
              }),
            ]),
            decisionMode: 'MANUAL',
            decisionOutcome: 'PENDING',
            requiresHumanDecision: true,
          }),
        },
        { returnDocument: 'after' },
      );
    });

    it('recovers from incomplete borrower inputs after the profile is completed and AI is retried', async () => {
      const retryableLoan = {
        _id: 'mongo-loan-recovery',
        id: 'loan-recovery',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'PERSONAL',
      };
      loanModel.findOneAndUpdate.mockResolvedValue(retryableLoan);
      mockRiskInputSources({ creditScore: 500, userId: 'user-1' });

      await service.executeAiScoring('mongo-loan-recovery');
      expect(creditScoringPort.scoreLoan).not.toHaveBeenCalled();
      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        {
          _id: 'mongo-loan-recovery',
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        {
          $set: expect.objectContaining({
            aiScoringFailureCode: 'LOAN_AI_INPUT_INCOMPLETE',
            aiScoringStatus: 'RETRY_REQUIRED',
            aiScoringMissingInputs: expect.arrayContaining([
              expect.objectContaining({
                field: 'person_income',
                issue: 'missing',
              }),
            ]),
            decisionMode: 'MANUAL',
            decisionOutcome: 'PENDING',
            requiresHumanDecision: true,
          }),
        },
        { returnDocument: 'after' },
      );

      mockRiskInputSources();
      creditScoringPort.scoreLoan.mockResolvedValueOnce({
        score: 470,
        probabilityOfDefault: 0.14,
        predictedStatus: 0,
        recommendation: 'Continue the standard staff review.',
        riskLevel: 'LOW',
        modelVersion: 'xgboost-credit-risk-v1',
      });

      await service.executeAiScoring('mongo-loan-recovery');

      expect(creditScoringPort.scoreLoan).toHaveBeenCalledWith(
        'loan-recovery',
        expect.objectContaining({
          creditHistoryLengthYears: 2,
          priorDefaultOnFile: 'N',
          personIncomeMonthlyVnd: 10_000_000,
        }),
      );
      expect(loanModel.findByIdAndUpdate).toHaveBeenLastCalledWith(
        'mongo-loan-recovery',
        expect.objectContaining({
          $set: expect.objectContaining({ aiScoringStatus: 'COMPLETED' }),
        }),
      );
    });

    it('classifies an out-of-range profile value as invalid', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        _id: 'mongo-loan-invalid',
        id: 'loan-invalid',
        borrowerId: 'user-1',
        status: 'APPLICATION',
        applicationStep: 'REVIEW',
        amount: 10_000_000,
        annualInterestRate: 18,
        loanIntent: 'PERSONAL',
      });
      mockRiskInputSources({ ...riskReadyProfile, employmentLengthYears: -2 });

      await service.executeAiScoring('mongo-loan-invalid');

      expect(creditScoringPort.scoreLoan).not.toHaveBeenCalled();
      expect(loanModel.findOneAndUpdate).toHaveBeenNthCalledWith(
        2,
        {
          _id: 'mongo-loan-invalid',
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
            aiScoringMissingInputs: expect.arrayContaining([
              expect.objectContaining({
                field: 'person_emp_length',
                issue: 'invalid',
              }),
            ]),
          }),
        }),
        { returnDocument: 'after' },
      );
    });

    it('does not score when another worker has already claimed the application', async () => {
      loanModel.findOneAndUpdate.mockResolvedValueOnce(null);

      await service.executeAiScoring('draft-1');

      expect(creditScoringPort.scoreLoan).not.toHaveBeenCalled();
      expect(loanModel.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('invalidates a persisted development mock when the active provider is HTTP', async () => {
      const legacyMock = {
        _id: 'mongo-loan-legacy',
        id: 'loan-legacy',
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
        applicationSignatureStatus: 'SIGNED',
        aiScoringStatus: 'COMPLETED',
        aiModelVersion: 'dev-mock-v1',
      };
      loanModel.exec.mockResolvedValueOnce(legacyMock);
      loanModel.findOneAndUpdate.mockResolvedValueOnce({
        ...legacyMock,
        applicationStep: 'REVIEW',
        aiScoringStatus: 'RUNNING',
      });
      Object.assign(deps.scoring, {
        config: {
          get: jest.fn().mockReturnValue('http'),
        },
      });
      jest.spyOn(deps.scoring, 'runAiScoring').mockResolvedValue('COMPLETED');
      jest
        .spyOn(deps.detail, 'getLoanReviewDetail')
        .mockResolvedValue({} as any);

      await service.requestAiRiskAssessment('loan-legacy', {
        ...loanReviewer,
        id: 'staff-1',
      });

      expect(loanModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: 'mongo-loan-legacy',
          $or: [
            { aiScoringStatus: { $nin: ['RUNNING', 'COMPLETED'] } },
            {
              aiScoringStatus: 'COMPLETED',
              aiModelVersion: { $in: ['dev-mock-v1', null] },
            },
          ],
        }),
        expect.any(Object),
        { returnDocument: 'after' },
      );
      expect(loanModel.findOneAndUpdate.mock.calls[0][1]).toEqual({
        $set: expect.objectContaining({
          aiModelVersion: null,
          aiProbabilityOfDefault: null,
          aiRiskLevel: null,
          aiScoredAt: null,
          aiScoringStatus: 'RUNNING',
        }),
      });
    });

    it('reuses a completed real-model result when the active provider is HTTP', async () => {
      const realResult = {
        _id: 'mongo-loan-real',
        id: 'loan-real',
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
        applicationSignatureStatus: 'SIGNED',
        aiScoringStatus: 'COMPLETED',
        aiModelVersion: 'xgboost-credit-risk-v1',
      };
      loanModel.exec.mockResolvedValueOnce(realResult);
      Object.assign(deps.scoring, {
        config: {
          get: jest.fn().mockReturnValue('http'),
        },
      });
      const detail = { id: 'loan-real' } as any;
      jest.spyOn(deps.detail, 'getLoanReviewDetail').mockResolvedValue(detail);

      const result = await service.requestAiRiskAssessment('loan-real', {
        ...loanReviewer,
        id: 'staff-1',
      });

      expect(result).toBe(detail);
      expect(loanModel.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });
});
