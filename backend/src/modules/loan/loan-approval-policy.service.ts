import {
  applicationConsentFilter,
  hasApplicationConsent,
} from './application-consent';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { toDecimal128 } from '@common/utils/decimal.util';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { SystemSettingsService } from '@modules/system-settings/system-settings.service';
import { User } from '@modules/users/schemas/user.schema';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  evaluateLoanDecision,
  LOAN_AUTO_APPROVAL_BATCH_LIMIT,
  type LoanDecisionPolicy,
} from './loan-decision.policy';
import { LoanReviewDecisionService } from './loan-review-decision.service';
import { toReviewNumber } from './loan-review-summary';
import {
  isLoanReviewReady,
  LOAN_REVIEW_FILTER,
  SUBMITTED_APPLICATION_FILTER,
} from './loan-review.policy';
import { AUTO_APPROVAL_ACTOR_ID } from './loan-scoring.constants';
import { LoanSnapshotsService } from './loan-snapshots.service';
import { Loan } from './schemas/loan.schema';
@Injectable()
export class LoanApprovalPolicyService {
  private readonly logger = new Logger(LoanApprovalPolicyService.name);
  constructor(
    @Inject(SystemSettingsService)
    @Optional()
    private readonly systemSettings: SystemSettingsService | undefined,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly snapshots: LoanSnapshotsService,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly loanReviewDecision: LoanReviewDecisionService,
  ) {}

  private async getBatchApprovalPolicy() {
    if (!this.systemSettings) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'System settings are unavailable',
      });
    }
    return this.systemSettings.getLoanRiskPolicy();
  }

  private async findBatchApprovalCandidates(
    policy: LoanDecisionPolicy,
    loanIds?: string[],
  ) {
    if (!policy.autoApprovalEnabled || policy.autoApprovalThreshold <= 0)
      return [];

    return this.loans
      .aggregate<{
        _id: Types.ObjectId;
        id: string;
        referenceCode?: string;
        amount: unknown;
        aiProbabilityOfDefault: number;
      }>([
        {
          $match: {
            ...SUBMITTED_APPLICATION_FILTER,
            $and: [applicationConsentFilter],
            aiScoringStatus: 'COMPLETED',
            aiProbabilityOfDefault: {
              $gte: 0,
              $lt: policy.autoApprovalThreshold,
            },
            decisionOutcome: { $in: ['PENDING', null] },
            ...(policy.maxAutoApprovalAmount !== null
              ? { amount: { $lte: policy.maxAutoApprovalAmount } }
              : {}),
            ...(loanIds ? { id: { $in: loanIds } } : {}),
          },
        },
        {
          $lookup: {
            from: this.users.collection.name,
            localField: 'borrowerId',
            foreignField: 'id',
            pipeline: [
              {
                $match: {
                  status: 'ACTIVE',
                  ekycStatus: 'APPROVED',
                  enabled: { $ne: false },
                },
              },
              { $project: { _id: 1 } },
            ],
            as: 'eligibleBorrower',
          },
        },
        { $match: { 'eligibleBorrower.0': { $exists: true } } },
        { $sort: { submittedAt: 1, _id: 1 } },
        { $limit: LOAN_AUTO_APPROVAL_BATCH_LIMIT + 1 },
        {
          $project: {
            id: 1,
            referenceCode: 1,
            amount: 1,
            aiProbabilityOfDefault: 1,
          },
        },
      ])
      .exec();
  }

  async previewAutoApprovalBatch() {
    const policy = await this.getBatchApprovalPolicy();
    const candidates = await this.findBatchApprovalCandidates(policy);
    return {
      policy,
      hasMore: candidates.length > LOAN_AUTO_APPROVAL_BATCH_LIMIT,
      loans: candidates
        .slice(0, LOAN_AUTO_APPROVAL_BATCH_LIMIT)
        .map((loan) => ({
          id: loan.id,
          referenceCode: loan.referenceCode ?? null,
          amount: toReviewNumber(loan.amount),
          probabilityOfDefault: loan.aiProbabilityOfDefault,
        })),
    };
  }

  async approveBatchByPolicy(
    loanIds: string[],
    policyVersion: string,
    staffId: string,
  ) {
    const policy = await this.getBatchApprovalPolicy();
    if (policy.policyVersion !== policyVersion) {
      throw new AppException(ErrorCode.LOAN_REVIEW_CONFLICT);
    }
    const candidates = await this.findBatchApprovalCandidates(policy, loanIds);
    const approvedIds: string[] = [];
    const failedIds: string[] = [];
    for (const loan of candidates) {
      try {
        const approved = await this.applyOperationalLoanDecision(
          String(loan._id),
          loan.id,
          loan.aiProbabilityOfDefault,
          { policy, staffId },
        );
        if (approved) approvedIds.push(loan.id);
      } catch {
        failedIds.push(loan.id);
        this.logger.warn('Unable to process a loan in the confirmed batch');
      }
    }
    return {
      approvedIds,
      failedIds,
      skippedIds: loanIds.filter(
        (id) => !approvedIds.includes(id) && !failedIds.includes(id),
      ),
    };
  }

  private async applyOperationalLoanDecision(
    loanStorageId: string,
    loanPublicId: string,
    probabilityOfDefault: number,
    batch?: { policy: LoanDecisionPolicy; staffId: string },
  ): Promise<boolean> {
    if (!this.systemSettings) return false;

    const policy =
      batch?.policy ??
      (typeof (this.systemSettings as any).getLoanRiskPolicy === 'function'
        ? await this.systemSettings.getLoanRiskPolicy()
        : {
            autoApprovalEnabled: true,
            autoApprovalThreshold:
              await this.systemSettings.getAutoApprovalThreshold(),
            assistedReviewThreshold: null,
            maxAutoApprovalAmount: null,
            policyVersion: 'legacy-loan-risk-policy',
          });
    const loan = await this.loans
      .findById(loanStorageId)
      .select(
        'id borrowerId amount status applicationStep aiScoringStatus contractFlowVersion applicationConsentAt applicationSignatureStatus',
      )
      .lean()
      .exec();
    if (!loan) return false;
    const allowedStatus = batch
      ? loan.status === 'APPLICATION' &&
        ['RECEIVED', 'REVIEW'].includes(loan.applicationStep ?? '')
      : isLoanReviewReady(loan);
    if (!allowedStatus) return false;

    const borrower = await this.users
      .findOne({ id: loan.borrowerId })
      .select('status ekycStatus enabled')
      .lean()
      .exec();
    const hardBlockers: string[] = [];
    if (
      !borrower ||
      borrower.enabled === false ||
      borrower.status !== 'ACTIVE'
    ) {
      hardBlockers.push('BORROWER_NOT_ACTIVE');
    }
    if (!borrower || borrower.ekycStatus !== 'APPROVED') {
      hardBlockers.push('EKYC_NOT_APPROVED');
    }
    if (!hasApplicationConsent(loan)) {
      hardBlockers.push('APPLICATION_CONSENT_REQUIRED');
    }

    const evaluation = evaluateLoanDecision(
      {
        probabilityOfDefault,
        loanAmount: Number(loan.amount?.toString?.() ?? loan.amount ?? 0),
        hardBlockers,
      },
      policy,
    );
    if (batch && evaluation.outcome !== 'APPROVED') return false;
    const evaluatedAt = new Date();
    const decisionSnapshot = {
      ...policy,
      probabilityOfDefault,
      hardBlockers,
      evaluation: evaluation.mode,
      outcome: evaluation.outcome,
      ...(batch ? { requestedBy: batch.staffId } : {}),
    };
    const decisionFilter: Record<string, unknown> = {
      _id: loanStorageId,
      status: loan.status,
      applicationStep: loan.applicationStep,
      ...(batch
        ? {
            aiScoringStatus: 'COMPLETED',
            aiProbabilityOfDefault: probabilityOfDefault,
            $and: [applicationConsentFilter],
            amount: loan.amount,
          }
        : {}),
      $or: [
        { decisionOutcome: 'PENDING' },
        { decisionOutcome: null },
        { decisionOutcome: { $exists: false } },
      ],
    };
    const update: Record<string, unknown> = {
      decisionMode: evaluation.mode,
      decisionOutcome: evaluation.outcome,
      decisionSource: evaluation.source,
      decisionReasons: evaluation.reasons,
      decisionPolicyVersion: policy.policyVersion,
      decisionPolicySnapshot: decisionSnapshot,
      decisionEvaluatedAt: evaluatedAt,
      requiresHumanDecision: evaluation.requiresHumanDecision,
    };
    if (evaluation.outcome === 'APPROVED') {
      const fundingSnapshot =
        await this.snapshots.fundingSnapshotFields(evaluatedAt);
      Object.assign(update, {
        status: 'FUNDING',
        applicationStep: null,
        approvedBy: AUTO_APPROVAL_ACTOR_ID,
        approvedAt: evaluatedAt,
        decisionDecidedAt: evaluatedAt,
        fundedAmount: toDecimal128(0),
        ...fundingSnapshot,
      });
    }

    const decided = await this.loans.findOneAndUpdate(
      decisionFilter,
      { $set: update },
      { returnDocument: 'after' },
    );
    if (!decided) return false;

    try {
      await this.auditLogs.create({
        action:
          evaluation.outcome === 'APPROVED'
            ? 'LOAN_AUTO_APPROVED'
            : 'LOAN_DECISION_PENDING',
        actorUserId: batch?.staffId ?? AUTO_APPROVAL_ACTOR_ID,
        result: 'SUCCESS',
        targetId: loanPublicId,
        targetType: 'LOAN',
        metadata: {
          decisionMode: evaluation.mode,
          decisionOutcome: evaluation.outcome,
          decisionReasons: evaluation.reasons,
          probabilityOfDefault,
          policyVersion: policy.policyVersion,
          autoApprovalThreshold: policy.autoApprovalThreshold,
          status: decided.status,
        },
      });
    } catch (error) {
      if (!batch) throw error;
      this.logger.warn(
        'Loan approved in batch but its audit event could not be saved',
      );
    }
    if (evaluation.outcome === 'APPROVED') {
      await this.loanReviewDecision.notifyReviewDecision(
        decided.borrowerId,
        'APPROVED',
        'AUTO',
      );
    } else {
      await this.loanReviewDecision.notifyPendingReview(decided.borrowerId);
    }
    return evaluation.outcome === 'APPROVED';
  }

  async autoApproveFromAi(
    loanStorageId: string,
    loanPublicId: string,
    probabilityOfDefault: number,
  ): Promise<void> {
    await this.applyOperationalLoanDecision(
      loanStorageId,
      loanPublicId,
      probabilityOfDefault,
    );
  }

  async deferDecisionToManualReview(
    loanStorageId: string,
    loanPublicId: string,
    reason: string,
  ) {
    let pending: any = null;
    try {
      pending = await this.loans.findOneAndUpdate(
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
            decisionMode: 'MANUAL',
            decisionOutcome: 'PENDING',
            decisionSource: 'SYSTEM_POLICY',
            decisionReasons: [reason],
            requiresHumanDecision: true,
          },
        },
        { returnDocument: 'after' },
      );
    } catch {
      this.logger.error(
        '[AI Scoring] Unable to queue manual decision for [redacted]',
      );
      return;
    }

    if (!pending) return;
    try {
      await this.auditLogs.create({
        action: 'LOAN_DECISION_PENDING',
        actorUserId: AUTO_APPROVAL_ACTOR_ID,
        result: 'SUCCESS',
        targetId: loanPublicId,
        targetType: 'LOAN',
        metadata: {
          decisionMode: 'MANUAL',
          decisionOutcome: 'PENDING',
          decisionReasons: [reason],
          source: 'DECISION_POLICY_FAILURE',
        },
      });
    } catch {
      this.logger.warn(
        '[AI Scoring] Manual decision audit failed for [redacted]',
      );
    }
    if (pending.borrowerId) {
      await this.loanReviewDecision.notifyPendingReview(
        String(pending.borrowerId),
      );
    }
  }

  private async applyAutoApprovalPolicy(): Promise<number> {
    return 0;
  }

  async saveAutoApprovalSettings(
    value: Record<string, unknown>,
    staffId: string,
  ) {
    if (!this.systemSettings) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'System settings are unavailable',
      });
    }

    const saved = await this.systemSettings.saveSection(
      'loan-risk',
      value,
      staffId,
    );
    let autoApprovedCount = 0;
    try {
      autoApprovedCount = await this.applyAutoApprovalPolicy();
    } catch {
      // The threshold is still saved. Existing applications remain reviewable
      // and can be picked up by a later save/retry if the bulk pass fails.
      this.logger.warn(
        'Unable to apply the updated auto-approval threshold to existing loans',
      );
    }
    return { ...saved, autoApprovedCount };
  }
}
