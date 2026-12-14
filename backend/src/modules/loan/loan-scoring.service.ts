import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import type { CreditScoringPort } from '@integrations/credit-scoring.port';
import { CREDIT_SCORING_PORT } from '@integrations/credit-scoring.port';
import { sha256Canonical } from '@modules/blockchain/blockchain.service';
import { EkycService } from '@modules/ekyc/ekyc.service';
import { SystemSettingsService } from '@modules/system-settings/system-settings.service';
import { User } from '@modules/users/schemas/user.schema';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { AiRecommendationService } from './ai-recommendation.service';
import { LoanAiContext } from './loan-ai-context';
import {
  sanitizeAiInputDiagnostics,
  type AiInputDiagnostic,
} from './loan-ai-input';
import { LoanApprovalPolicyService } from './loan-approval-policy.service';
import { LoanReviewDecisionService } from './loan-review-decision.service';
import { LOAN_REVIEW_FILTER } from './loan-review.policy';
import {
  AI_SCORING_FAILURE_CATEGORIES,
  AI_SCORING_MAX_AUTOMATIC_ATTEMPTS,
  AI_SCORING_PROVIDER_DISABLED,
  AI_SCORING_RETRY_BASE_DELAY_MS,
  AI_SCORING_RETRY_MAX_DELAY_MS,
} from './loan-scoring.constants';
import { Loan } from './schemas/loan.schema';
@Injectable()
export class LoanScoringService {
  private readonly logger = new Logger(LoanScoringService.name);
  constructor(
    @InjectModel(BorrowerProfile.name)
    private readonly borrowerProfiles: Model<BorrowerProfile>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @Inject(EkycService)
    @Optional()
    private readonly ekycService: EkycService | undefined,
    private readonly aiContext: LoanAiContext,
    @Inject(CREDIT_SCORING_PORT)
    private readonly creditScoring: CreditScoringPort,
    @Inject(AiRecommendationService)
    @Optional()
    private readonly aiRecommendation: AiRecommendationService | undefined,
    @Inject(SystemSettingsService)
    @Optional()
    private readonly systemSettings: SystemSettingsService | undefined,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly loanApprovalPolicy: LoanApprovalPolicyService,
    private readonly loanReviewDecision: LoanReviewDecisionService,
    @Inject(ConfigService)
    @Optional()
    private readonly config: ConfigService | undefined,
  ) {}

  async runAiScoring(
    loan: Loan & { _id: unknown },
  ): Promise<'COMPLETED' | 'RETRY_REQUIRED' | 'FAILED'> {
    const loanStorageId = String(loan._id);
    const loanPublicId = String(loan.id ?? loanStorageId);
    try {
      let [profile, borrower] = await Promise.all([
        this.borrowerProfiles
          .findOne({ userId: loan.borrowerId })
          .lean()
          .exec(),
        this.users
          .findOne({ id: loan.borrowerId })
          .select('dateOfBirth')
          .lean()
          .exec(),
      ]);
      if (!borrower?.dateOfBirth && this.ekycService) {
        const restored =
          await this.ekycService.ensureApprovedDateOfBirthProjection(
            loan.borrowerId,
          );
        if (restored) {
          borrower = await this.users
            .findOne({ id: loan.borrowerId })
            .select('dateOfBirth')
            .lean()
            .exec();
        }
      }
      const { input, snapshot } =
        await this.aiContext.buildLoanRiskPredictionInput(
          loan,
          profile,
          borrower,
        );
      const aiResponse = await this.creditScoring.scoreLoan(
        loanPublicId,
        input,
      );

      let recommendationText = aiResponse.recommendation;
      if (
        this.aiRecommendation &&
        (await this.aiRecommendation.hasConfiguredKeys())
      ) {
        const ctx = await this.aiContext.buildRecommendationContextForLoan(
          loan,
          {
            probabilityOfDefault: aiResponse.probabilityOfDefault,
            riskLevel: aiResponse.riskLevel,
            modelScore: aiResponse.score,
            loanAmountVnd: input.loanAmountVnd,
            termMonths: Number(loan.termMonths ?? 12),
            annualInterestRate: input.loanAnnualInterestRate,
            monthlyIncomeVnd: input.personIncomeMonthlyVnd,
            loanPercentIncome: input.loanPercentIncome,
            age: input.personAge,
            employmentLengthYears: input.personEmploymentLengthYears,
            homeOwnership: input.personHomeOwnership,
            creditHistoryLengthYears: input.creditHistoryLengthYears,
            profile,
            borrower,
          },
        );
        const generated =
          await this.aiRecommendation.generateRecommendation(ctx);
        if (generated.text) {
          recommendationText = generated.text;
        }
      }

      const aiResultUpdate: Record<string, unknown> = {
        aiPredictedStatus: aiResponse.predictedStatus,
        aiProbabilityOfDefault: aiResponse.probabilityOfDefault,
        aiRecommendation: recommendationText,
        aiRiskLevel: aiResponse.riskLevel,
        aiRiskScore: aiResponse.score,
        aiModelVersion: aiResponse.modelVersion,
        aiScoredAt: new Date(),
        aiScoringFailureCode: null,
        aiScoringFailureCategory: null,
        aiScoringMissingInputs: [],
        aiScoringStatus: 'COMPLETED',
        aiScoringNextRetryAt: null,
        aiInputHash: sha256Canonical(snapshot),
        aiInputSnapshot: snapshot,
      };
      // A missing optional settings provider must fail closed. The AI result
      // remains stored for staff context, but the loan must still be queued
      // for a human decision instead of becoming an unreviewable assessment.
      if (!this.systemSettings) {
        Object.assign(aiResultUpdate, {
          decisionMode: 'MANUAL',
          decisionOutcome: 'PENDING',
          decisionSource: 'SYSTEM_POLICY',
          decisionReasons: ['DECISION_POLICY_UNAVAILABLE'],
          requiresHumanDecision: true,
        });
      }
      await this.loans.findByIdAndUpdate(loanStorageId, {
        $set: aiResultUpdate,
      });

      await this.auditLogs.create({
        action: 'AI_SCORING_COMPLETED',
        actorUserId: 'system',
        result: 'SUCCESS',
        targetId: loanStorageId,
        targetType: 'LOAN',
        correlationId: loanPublicId,
        metadata: {
          modelVersion: aiResponse.modelVersion,
          probabilityOfDefault: aiResponse.probabilityOfDefault,
          riskLevel: aiResponse.riskLevel,
        },
      });

      // The model's predictedStatus is a technical model flag. The operational
      // auto-approval policy is evaluated here from the admin-configured
      // probability threshold and is deliberately snapshotted in the audit log.
      try {
        await this.loanApprovalPolicy.autoApproveFromAi(
          loanStorageId,
          loanPublicId,
          aiResponse.probabilityOfDefault,
        );
      } catch {
        // A settings/decision write failure must not turn a valid AI result into
        // a retryable scoring failure. The application remains reviewable.
        this.logger.warn(
          '[AI Scoring] Auto-approval was not completed for [redacted]',
        );
        await this.loanApprovalPolicy.deferDecisionToManualReview(
          loanStorageId,
          loanPublicId,
          'DECISION_POLICY_UNAVAILABLE',
        );
      }
      return 'COMPLETED';
    } catch (error) {
      const failureCode = this.aiScoringFailureCode(error);
      const failureCategory = this.aiScoringFailureCategory(error, failureCode);
      const missingInputs = this.aiScoringMissingInputs(error);
      const attemptCount = (loan.aiScoringAttemptCount ?? 0) + 1;
      const retryable =
        failureCategory !== AI_SCORING_FAILURE_CATEGORIES.PERMANENT &&
        attemptCount < AI_SCORING_MAX_AUTOMATIC_ATTEMPTS;
      const nextRetryAt = retryable
        ? new Date(
            Date.now() +
              Math.min(
                AI_SCORING_RETRY_MAX_DELAY_MS,
                AI_SCORING_RETRY_BASE_DELAY_MS *
                  2 ** Math.max(0, attemptCount - 1),
              ),
          )
        : null;
      const persistedStatus =
        failureCode === ErrorCode.LOAN_AI_INPUT_INCOMPLETE
          ? 'RETRY_REQUIRED'
          : retryable
            ? 'RETRY_REQUIRED'
            : 'FAILED';
      this.logger.warn(
        '[AI Scoring] Failed for loan [redacted]: [redacted] ([redacted])',
      );
      const failedAssessment = await this.loans.findOneAndUpdate(
        {
          _id: loanStorageId,
          ...LOAN_REVIEW_FILTER,
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        {
          $set: {
            aiScoringFailureCode: failureCode,
            aiScoringFailureCategory: failureCategory,
            aiScoringMissingInputs: missingInputs,
            aiScoringStatus: persistedStatus,
            aiScoringAttemptCount: attemptCount,
            aiScoringNextRetryAt: nextRetryAt,
            decisionMode: retryable ? null : 'MANUAL',
            decisionOutcome: 'PENDING',
            decisionSource: 'SYSTEM_POLICY',
            decisionReasons: [failureCode],
            requiresHumanDecision: !retryable,
          },
        },
        { returnDocument: 'after' },
      );
      await this.auditLogs.create({
        action: 'AI_SCORING_FAILED',
        actorUserId: 'system',
        result: 'FAILURE',
        targetId: loanStorageId,
        targetType: 'LOAN',
        correlationId: loanPublicId,
        metadata: {
          failureCode,
          failureCategory,
          retryable,
          attemptCount,
          nextRetryAt,
          ...(missingInputs.length > 0 ? { missingInputs } : {}),
        },
      });
      if (failedAssessment) {
        if (retryable) {
          await this.auditLogs.create({
            action: 'AI_SCORING_RETRY_SCHEDULED',
            actorUserId: 'system',
            result: 'SUCCESS',
            targetId: loanPublicId,
            targetType: 'LOAN',
            metadata: {
              failureCode,
              failureCategory,
              attemptCount,
              nextRetryAt,
            },
          });
        } else {
          await this.auditLogs.create({
            action: 'LOAN_DECISION_PENDING',
            actorUserId: 'system',
            result: 'SUCCESS',
            targetId: loanPublicId,
            targetType: 'LOAN',
            metadata: {
              decisionMode: 'MANUAL',
              decisionOutcome: 'PENDING',
              decisionReasons: [failureCode],
              source: 'AI_SCORING_FAILURE',
            },
          });
          await this.loanReviewDecision.notifyPendingReview(loan.borrowerId);
        }
      }
      return persistedStatus === 'FAILED' ? 'FAILED' : 'RETRY_REQUIRED';
    }
  }

  private aiScoringFailureCode(error: unknown): ErrorCode {
    if (
      error instanceof AppException &&
      error.code === ErrorCode.LOAN_AI_INPUT_INCOMPLETE
    ) {
      return error.code;
    }
    return ErrorCode.AI_SCORING_UNAVAILABLE;
  }

  private aiScoringFailureCategory(
    error: unknown,
    failureCode: ErrorCode,
  ): string {
    if (failureCode === ErrorCode.LOAN_AI_INPUT_INCOMPLETE) {
      return AI_SCORING_FAILURE_CATEGORIES.PERMANENT;
    }
    if (error instanceof AppException) {
      const response = error.getResponse();
      if (response && typeof response === 'object') {
        const category = (response as Record<string, unknown>).failureCategory;
        if (
          typeof category === 'string' &&
          Object.values(AI_SCORING_FAILURE_CATEGORIES).includes(category as any)
        ) {
          return category;
        }
      }
    }
    return failureCode === ErrorCode.AI_SCORING_UNAVAILABLE
      ? AI_SCORING_FAILURE_CATEGORIES.UNAVAILABLE
      : AI_SCORING_FAILURE_CATEGORIES.PERMANENT;
  }

  private aiScoringMissingInputs(error: unknown): AiInputDiagnostic[] {
    if (!(error instanceof AppException)) return [];
    const response = error.getResponse();
    if (!response || typeof response !== 'object') return [];
    return sanitizeAiInputDiagnostics(
      (response as Record<string, unknown>).missingInputs,
    );
  }

  isAiScoringDisabled(): boolean {
    return (
      this.config?.get<string>('integrations.creditScoringProvider') ===
      AI_SCORING_PROVIDER_DISABLED
    );
  }

  /**
   * A completed score is reusable only when it came from the active runtime
   * provider.  This prevents old development-mock results from remaining
   * authoritative after switching the application to the real HTTP model.
   */
  isReusableAiAssessment(loan: Loan): boolean {
    if (loan.aiScoringStatus !== 'COMPLETED') return false;
    const provider =
      this.config?.get<string>('integrations.creditScoringProvider') ??
      'development';
    if (provider !== 'http') return true;
    return (
      Boolean(loan.aiModelVersion) && loan.aiModelVersion !== 'dev-mock-v1'
    );
  }

  shouldRescoreLegacyMock(loan: Loan): boolean {
    const provider =
      this.config?.get<string>('integrations.creditScoringProvider') ??
      'development';
    return (
      provider === 'http' &&
      loan.aiScoringStatus === 'COMPLETED' &&
      (!loan.aiModelVersion || loan.aiModelVersion === 'dev-mock-v1')
    );
  }
}
