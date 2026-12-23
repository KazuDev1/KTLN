import {
  applicationConsentFilter,
  hasApplicationConsent,
} from './application-consent';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { StaffLoanReviewDetail } from './dto/staff-loan-review.dto';
import { LoanReviewDetailService } from './loan-review-detail.service';
import {
  LOAN_REVIEW_FILTER,
  SUBMITTED_APPLICATION_FILTER,
} from './loan-review.policy';
import {
  AI_SCORING_FAILURE_CATEGORIES,
  AI_SCORING_MAX_AUTOMATIC_ATTEMPTS,
  AI_SCORING_PROCESSING_STALE_MS,
  AI_SCORING_RECOVERY_BATCH_SIZE,
} from './loan-scoring.constants';
import { LoanScoringService } from './loan-scoring.service';
import { Loan } from './schemas/loan.schema';
@Injectable()
export class LoanScoringRecoveryService {
  private readonly logger = new Logger(LoanScoringRecoveryService.name);
  constructor(
    private readonly loanScoring: LoanScoringService,
    private readonly loanReviewDetail: LoanReviewDetailService,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
  ) {}

  /**
   * Starts the same per-Loan risk workflow used by submission.  The Mongo
   * update acts as the concurrency claim, so a retry cannot launch a second
   * model call while one is already RUNNING.
   */
  async executeAiScoring(loanStorageId: string): Promise<void> {
    if (this.loanScoring.isAiScoringDisabled()) {
      await this.markAiScoringPending(loanStorageId, 'AI_DISABLED');
      return;
    }
    const loan = await this.claimAiScoring(loanStorageId);
    if (!loan) {
      return;
    }
    await this.loanScoring.runAiScoring(loan);
  }

  /**
   * Claims and processes one record selected by the recovery worker. Stale
   * RUNNING records are allowed here only after the worker timeout has passed.
   */
  private async executeAiScoringRecovery(
    loanStorageId: string,
  ): Promise<'SKIPPED' | 'COMPLETED' | 'RETRY_REQUIRED' | 'FAILED'> {
    if (this.loanScoring.isAiScoringDisabled()) return 'SKIPPED';
    const loan = await this.claimAiScoring(loanStorageId, {
      allowStaleProcessing: true,
      allowCompletedWithoutScore: true,
    });
    if (!loan) return 'SKIPPED';
    if (
      (loan.aiScoringAttemptCount ?? 0) >= AI_SCORING_MAX_AUTOMATIC_ATTEMPTS
    ) {
      await this.markAiScoringExhausted(
        loanStorageId,
        String(loan.id ?? loanStorageId),
      );
      return 'FAILED';
    }
    try {
      const outcome = await this.loanScoring.runAiScoring(loan);
      return outcome === 'COMPLETED'
        ? 'COMPLETED'
        : outcome === 'FAILED'
          ? 'FAILED'
          : 'RETRY_REQUIRED';
    } catch {
      this.logger.error(
        '[CREDIT_SCORING_RECOVERY] worker failed for loan [redacted]',
      );
      return 'FAILED';
    }
  }

  /**
   * Bounded database-side sweep for applications that still need their first
   * valid score. Each candidate is claimed atomically before calling the AI
   * provider, so multiple backend instances cannot duplicate a score.
   */
  async recoverPendingAiScorings(
    limit = AI_SCORING_RECOVERY_BATCH_SIZE,
  ): Promise<{
    pending: number;
    claimed: number;
    succeeded: number;
    retried: number;
    failed: number;
  }> {
    if (this.loanScoring.isAiScoringDisabled()) {
      return { pending: 0, claimed: 0, succeeded: 0, retried: 0, failed: 0 };
    }

    const now = new Date();
    const staleBefore = new Date(
      now.getTime() - AI_SCORING_PROCESSING_STALE_MS,
    );
    const boundedLimit = Math.min(
      AI_SCORING_RECOVERY_BATCH_SIZE,
      Math.max(1, Number(limit) || AI_SCORING_RECOVERY_BATCH_SIZE),
    );
    const retryableStatus = {
      $in: [null, 'PENDING', 'RETRY_REQUIRED', 'COMPLETED'],
    };
    const scoreMissing = {
      $or: [{ aiRiskScore: null }, { aiRiskScore: { $exists: false } }],
    };
    const decisionPending = {
      $or: [
        { decisionOutcome: 'PENDING' },
        { decisionOutcome: null },
        { decisionOutcome: { $exists: false } },
      ],
    };
    const attemptAvailable = {
      $or: [
        { aiScoringAttemptCount: { $lt: AI_SCORING_MAX_AUTOMATIC_ATTEMPTS } },
        { aiScoringAttemptCount: { $exists: false } },
        { aiScoringAttemptCount: null },
      ],
    };
    const retryDue = {
      $or: [
        { aiScoringNextRetryAt: null },
        { aiScoringNextRetryAt: { $lte: now } },
        { aiScoringNextRetryAt: { $exists: false } },
      ],
    };
    const retryable = {
      aiScoringStatus: retryableStatus,
      $and: [retryDue, attemptAvailable],
    };
    const staleProcessing = {
      aiScoringStatus: 'RUNNING',
      $or: [
        { aiScoringLastAttemptAt: { $lt: staleBefore } },
        { aiScoringLastAttemptAt: null },
        { aiScoringLastAttemptAt: { $exists: false } },
      ],
    };
    const filter: Record<string, unknown> = {
      ...SUBMITTED_APPLICATION_FILTER,
      $and: [
        applicationConsentFilter,
        { $or: [retryable, staleProcessing] },
        scoreMissing,
        decisionPending,
        {
          aiScoringFailureCategory: {
            $ne: AI_SCORING_FAILURE_CATEGORIES.PERMANENT,
          },
        },
      ],
    };
    const query: any = this.loans
      .find(filter)
      .select('_id')
      .sort({ aiScoringNextRetryAt: 1, submittedAt: 1, _id: 1 })
      .limit(boundedLimit)
      .lean();
    const candidates =
      typeof query?.exec === 'function' ? await query.exec() : query;
    const summary = {
      pending: Array.isArray(candidates) ? candidates.length : 0,
      claimed: 0,
      succeeded: 0,
      retried: 0,
      failed: 0,
    };

    for (const candidate of Array.isArray(candidates) ? candidates : []) {
      const candidateId = candidate._id ?? candidate.id;
      if (!candidateId) {
        summary.failed += 1;
        continue;
      }
      const outcome = await this.executeAiScoringRecovery(String(candidateId));
      if (outcome !== 'SKIPPED') summary.claimed += 1;
      if (outcome === 'COMPLETED') summary.succeeded += 1;
      if (outcome === 'RETRY_REQUIRED') summary.retried += 1;
      if (outcome === 'FAILED') summary.failed += 1;
    }
    return summary;
  }

  /** Staff may reuse a completed assessment or request a retry after failure. */
  async requestAiRiskAssessment(
    loanPublicId: string,
    actor: AuthenticatedUser,
  ): Promise<StaffLoanReviewDetail> {
    const staffUserId = actor.id;
    const existing = await this.loans.findOne({ id: loanPublicId }).exec();
    if (!existing) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (!hasApplicationConsent(existing)) {
      throw new AppException(ErrorCode.LOAN_NOT_REVIEWABLE);
    }

    if (
      existing.aiScoringStatus === 'RUNNING' ||
      this.loanScoring.isReusableAiAssessment(existing)
    ) {
      return this.loanReviewDetail.getLoanReviewDetail(loanPublicId, actor);
    }
    if (
      existing.status !== 'APPLICATION' ||
      !['RECEIVED', 'REVIEW'].includes(existing.applicationStep ?? '')
    ) {
      throw new AppException(ErrorCode.LOAN_NOT_REVIEWABLE);
    }

    const allowLegacyMockRescore =
      this.loanScoring.shouldRescoreLegacyMock(existing);
    const claimed = await this.claimAiScoring(String(existing._id), {
      allowLegacyMockRescore,
      allowCompletedWithoutScore:
        existing.aiRiskScore == null && !allowLegacyMockRescore,
      ignoreBackoff: true,
    });
    if (claimed) {
      await this.auditLogs.create({
        action: 'AI_SCORING_REQUESTED',
        actorUserId: staffUserId,
        result: 'SUCCESS',
        targetId: String(claimed._id),
        targetType: 'LOAN',
        correlationId: loanPublicId,
        metadata: { source: 'STAFF_REVIEW' },
      });
      void this.loanScoring.runAiScoring(claimed).catch(() => {
        this.logger.error(
          'Unexpected AI scoring worker failure for loan [redacted]',
        );
      });
    }
    return this.loanReviewDetail.getLoanReviewDetail(loanPublicId, actor);
  }

  private async claimAiScoring(
    loanStorageId: string,
    options: {
      allowLegacyMockRescore?: boolean;
      allowStaleProcessing?: boolean;
      allowCompletedWithoutScore?: boolean;
      ignoreBackoff?: boolean;
    } = {},
  ) {
    const statusConditions: Array<Record<string, unknown>> = [
      { aiScoringStatus: { $nin: ['RUNNING', 'COMPLETED'] } },
    ];
    if (options.allowStaleProcessing) {
      const staleBefore = new Date(Date.now() - AI_SCORING_PROCESSING_STALE_MS);
      statusConditions.push({
        aiScoringStatus: 'RUNNING',
        $or: [
          { aiScoringLastAttemptAt: { $lt: staleBefore } },
          { aiScoringLastAttemptAt: null },
          { aiScoringLastAttemptAt: { $exists: false } },
        ],
      });
    }
    if (options.allowLegacyMockRescore) {
      statusConditions.push({
        aiScoringStatus: 'COMPLETED',
        aiModelVersion: { $in: ['dev-mock-v1', null] },
      });
    }
    if (options.allowCompletedWithoutScore) {
      statusConditions.push({
        aiScoringStatus: 'COMPLETED',
        $or: [{ aiRiskScore: null }, { aiRiskScore: { $exists: false } }],
      });
    }
    const aiScoringStatus =
      statusConditions.length === 1 &&
      !options.allowStaleProcessing &&
      !options.allowCompletedWithoutScore
        ? statusConditions[0]
        : { $or: statusConditions };
    const setFields: Record<string, unknown> = {
      applicationStep: 'REVIEW',
      aiScoringFailureCode: null,
      aiScoringFailureCategory: null,
      aiScoringMissingInputs: [],
      aiScoringStatus: 'RUNNING',
      aiScoringLastAttemptAt: new Date(),
      aiScoringNextRetryAt: null,
    };
    if (options.allowLegacyMockRescore) {
      // Do not expose a stale mock assessment while the real provider is
      // running (or if it later fails). The next completed result is written
      // atomically to these same Loan-only fields.
      Object.assign(setFields, {
        aiPredictedStatus: null,
        aiProbabilityOfDefault: null,
        aiRecommendation: null,
        aiRiskLevel: null,
        aiRiskScore: null,
        aiModelVersion: null,
        aiScoredAt: null,
        aiInputHash: null,
        aiInputSnapshot: null,
        aiScoringMissingInputs: [],
      });
    }
    const filter: Record<string, unknown> = {
      _id: loanStorageId,
      ...SUBMITTED_APPLICATION_FILTER,
      $and: [applicationConsentFilter],
      ...aiScoringStatus,
    };
    if (!options.ignoreBackoff) {
      filter.$and = [
        applicationConsentFilter,
        {
          $or: [
            { aiScoringNextRetryAt: null },
            { aiScoringNextRetryAt: { $lte: new Date() } },
            { aiScoringNextRetryAt: { $exists: false } },
          ],
        },
      ];
    }
    return this.loans.findOneAndUpdate(
      filter,
      {
        $set: setFields,
      },
      { returnDocument: 'after' },
    );
  }

  private async markAiScoringPending(
    loanStorageId: string,
    failureCode: string,
  ): Promise<void> {
    await this.loans.findOneAndUpdate(
      {
        _id: loanStorageId,
        ...SUBMITTED_APPLICATION_FILTER,
        $or: [
          { aiScoringStatus: { $nin: ['COMPLETED'] } },
          { aiScoringStatus: null },
          { aiScoringStatus: { $exists: false } },
        ],
        $and: [
          applicationConsentFilter,
          {
            $or: [{ aiRiskScore: null }, { aiRiskScore: { $exists: false } }],
          },
          {
            $or: [
              { decisionOutcome: 'PENDING' },
              { decisionOutcome: null },
              { decisionOutcome: { $exists: false } },
            ],
          },
        ],
      },
      {
        $set: {
          ...LOAN_REVIEW_FILTER,
          aiScoringStatus: 'RETRY_REQUIRED',
          aiScoringFailureCode: failureCode,
          aiScoringFailureCategory: AI_SCORING_FAILURE_CATEGORIES.DISABLED,
          aiScoringNextRetryAt: null,
          decisionMode: null,
          decisionOutcome: 'PENDING',
          decisionSource: 'SYSTEM_POLICY',
          decisionReasons: [failureCode],
          requiresHumanDecision: false,
        },
      },
      { returnDocument: 'after' },
    );
  }

  private async markAiScoringExhausted(
    loanStorageId: string,
    loanPublicId: string,
  ): Promise<void> {
    const failed = await this.loans.findOneAndUpdate(
      {
        _id: loanStorageId,
        ...LOAN_REVIEW_FILTER,
        aiScoringStatus: 'RUNNING',
      },
      {
        $set: {
          aiScoringStatus: 'FAILED',
          aiScoringFailureCategory: AI_SCORING_FAILURE_CATEGORIES.PERMANENT,
          aiScoringNextRetryAt: null,
          decisionMode: 'MANUAL',
          decisionOutcome: 'PENDING',
          decisionSource: 'SYSTEM_POLICY',
          decisionReasons: ['AI_SCORING_MAX_ATTEMPTS_EXCEEDED'],
          requiresHumanDecision: true,
        },
      },
      { returnDocument: 'after' },
    );
    if (!failed) return;
    await this.auditLogs.create({
      action: 'AI_SCORING_FAILED',
      actorUserId: 'system',
      result: 'FAILURE',
      targetId: loanStorageId,
      targetType: 'LOAN',
      correlationId: loanPublicId,
      metadata: {
        failureCode: 'AI_SCORING_MAX_ATTEMPTS_EXCEEDED',
        failureCategory: AI_SCORING_FAILURE_CATEGORIES.PERMANENT,
      },
    });
  }
}
