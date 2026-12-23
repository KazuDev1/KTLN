import {
  applicationConsentFilter,
  hasApplicationConsent,
} from './application-consent';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { requireReviewer } from '@common/security/review-permissions';
import { toDecimal128 } from '@common/utils/decimal.util';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { NotificationService } from '@modules/notification/notification.service';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BorrowingCapacityService } from './borrowing-capacity.service';
import { RejectLoanDto } from './dto/staff-loan-review.dto';
import { isLoanReviewReady, LOAN_REVIEW_FILTER } from './loan-review.policy';
import { LoanSnapshotsService } from './loan-snapshots.service';
import { LoanWorkflowService } from './loan-workflow.service';
import { Loan } from './schemas/loan.schema';
@Injectable()
export class LoanReviewDecisionService {
  private readonly logger = new Logger(LoanReviewDecisionService.name);
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    private readonly snapshots: LoanSnapshotsService,
    @Inject(BorrowingCapacityService)
    @Optional()
    private readonly borrowingCapacity: BorrowingCapacityService | undefined,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly workflow: LoanWorkflowService,
    private readonly notifications: NotificationService,
  ) {}

  async approveLoan(loanId: string, actor: AuthenticatedUser) {
    const reviewerId = requireReviewer(actor, 'decideLoan');
    const currentQuery: any = this.loans.findOne({
      id: loanId,
      ...LOAN_REVIEW_FILTER,
    });
    const current =
      typeof currentQuery?.exec === 'function'
        ? await currentQuery.exec()
        : currentQuery;
    if (!current) {
      return this.throwReviewDecisionError(loanId);
    }
    if (!hasApplicationConsent(current)) {
      throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
    }
    const decidedAt = new Date();
    const fundingSnapshot =
      await this.snapshots.fundingSnapshotFields(decidedAt);
    const loan = await this.loans.findOneAndUpdate(
      {
        id: loanId,
        ...LOAN_REVIEW_FILTER,
        $and: [applicationConsentFilter],
        $or: [
          { decisionOutcome: 'PENDING' },
          { decisionOutcome: null },
          { decisionOutcome: { $exists: false } },
        ],
      },
      {
        $set: {
          status: 'FUNDING',
          applicationStep: null,
          approvedBy: reviewerId,
          approvedAt: decidedAt,
          decisionMode:
            current.decisionMode === 'ASSISTED' ? 'ASSISTED' : 'MANUAL',
          decisionOutcome: 'APPROVED',
          decisionSource: 'STAFF',
          decisionReasons: [
            ...(current.decisionReasons ?? []),
            'STAFF_APPROVED',
          ],
          decisionDecidedAt: decidedAt,
          requiresHumanDecision: false,
          fundedAmount: toDecimal128(0),
          ...fundingSnapshot,
        },
      },
      { returnDocument: 'after' },
    );

    if (!loan) {
      return this.throwReviewDecisionError(loanId);
    }
    await this.borrowingCapacity?.releaseApplication(String(loan.id));

    try {
      await this.auditLogs.create({
        action: 'LOAN_APPROVED',
        actorUserId: reviewerId,
        result: 'SUCCESS',
        targetId: loanId,
        targetType: 'LOAN',
        metadata: {
          aiFailureCodeAtDecision: loan.aiScoringFailureCode ?? null,
          aiRiskLevelAtDecision: loan.aiRiskLevel ?? null,
          aiScoringStatusAtDecision: loan.aiScoringStatus ?? null,
          decision: 'APPROVE',
          status: loan.status,
        },
      });
    } catch {
      this.logger.warn('Unable to write approval audit for loan [redacted]');
    }
    await this.workflow.recordWorkflowEvent({
      aggregateType: 'LOAN',
      aggregateId: String(loan.id),
      eventType: 'LOAN_STATUS_CHANGED',
      actorRole: 'ADMIN',
      actorId: reviewerId,
      subjectId: String(loan.borrowerId),
      idempotencyKey: `status:${loan.status}:${loan.decisionDecidedAt?.toISOString?.() ?? decidedAt.toISOString()}`,
      occurredAt: loan.decisionDecidedAt ?? decidedAt,
      details: {
        fromStatus: String(current.status),
        toStatus: String(loan.status),
      },
    });
    await this.notifyReviewDecision(loan.borrowerId, 'APPROVED', 'STAFF');

    return loan;
  }

  async rejectLoan(
    loanId: string,
    actor: AuthenticatedUser,
    reason: string | RejectLoanDto,
  ) {
    const reviewerId = requireReviewer(actor, 'decideLoan');
    const normalizedReason =
      typeof reason === 'string' ? reason.trim() : reason?.reason?.trim();
    if (!normalizedReason || normalizedReason.length < 5) {
      throw new AppException(ErrorCode.LOAN_REJECTION_REASON_REQUIRED);
    }

    const loan = await this.loans.findOneAndUpdate(
      {
        id: loanId,
        ...LOAN_REVIEW_FILTER,
        $or: [
          { decisionOutcome: 'PENDING' },
          { decisionOutcome: null },
          { decisionOutcome: { $exists: false } },
        ],
      },
      {
        $set: {
          status: 'STOPPED',
          applicationStep: null,
          rejectedBy: reviewerId,
          rejectedAt: new Date(),
          rejectionReason: normalizedReason,
          decisionMode: 'MANUAL',
          decisionOutcome: 'REJECTED',
          decisionSource: 'STAFF',
          decisionReasons: ['STAFF_REJECTED'],
          decisionDecidedAt: new Date(),
          requiresHumanDecision: false,
        },
      },
      { returnDocument: 'after' },
    );

    if (!loan) {
      return this.throwReviewDecisionError(loanId);
    }

    try {
      await this.auditLogs.create({
        action: 'LOAN_REJECTED',
        actorUserId: reviewerId,
        result: 'SUCCESS',
        targetId: loanId,
        targetType: 'LOAN',
        metadata: {
          aiFailureCodeAtDecision: loan.aiScoringFailureCode ?? null,
          aiRiskLevelAtDecision: loan.aiRiskLevel ?? null,
          aiScoringStatusAtDecision: loan.aiScoringStatus ?? null,
          decision: 'REJECT',
          reason: normalizedReason,
          status: loan.status,
        },
      });
    } catch {
      this.logger.warn('Unable to write rejection audit for loan [redacted]');
    }
    const rejectedAt = loan.rejectedAt ?? new Date();
    await this.workflow.recordWorkflowEvent({
      aggregateType: 'LOAN',
      aggregateId: String(loan.id),
      eventType: 'LOAN_STATUS_CHANGED',
      actorRole: 'ADMIN',
      actorId: reviewerId,
      subjectId: String(loan.borrowerId),
      idempotencyKey: `status:REJECTED:${rejectedAt.toISOString()}`,
      occurredAt: rejectedAt,
      details: { toStatus: 'REJECTED' },
    });
    await this.notifyReviewDecision(loan.borrowerId, 'REJECTED', 'STAFF');

    return loan;
  }

  private async throwReviewDecisionError(loanId: string): Promise<never> {
    const lookup: any = this.loans.findOne({ id: loanId });
    const existing = lookup?.select
      ? await lookup
          .select('status applicationStep aiScoringStatus decisionOutcome')
          .lean()
          .exec()
      : await lookup;
    if (!existing) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (
      ['FUNDING', 'FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED'].includes(
        existing.status,
      ) ||
      existing.decisionOutcome === 'APPROVED' ||
      existing.decisionOutcome === 'REJECTED'
    ) {
      throw new AppException(ErrorCode.LOAN_ALREADY_REVIEWED);
    }
    if (!isLoanReviewReady(existing)) {
      throw new AppException(ErrorCode.LOAN_NOT_REVIEWABLE);
    }
    throw new AppException(ErrorCode.LOAN_REVIEW_CONFLICT);
  }

  async notifyReviewDecision(
    borrowerId: string,
    decision: 'APPROVED' | 'REJECTED',
    source: 'AUTO' | 'STAFF' = 'STAFF',
  ) {
    try {
      const isAutoApproval = source === 'AUTO' && decision === 'APPROVED';
      await this.notifications.create(
        borrowerId,
        decision === 'APPROVED'
          ? isAutoApproval
            ? 'Khoản vay tự động duyệt'
            : 'Khoản vay được phê duyệt'
          : 'Khoản vay bị từ chối',
        decision === 'APPROVED'
          ? isAutoApproval
            ? 'Hồ sơ vay của bạn đã được tự động phê duyệt và đang mở gọi vốn.'
            : 'Hồ sơ vay của bạn đã được phê duyệt và đang mở gọi vốn.'
          : 'Khoản vay của bạn đã bị từ chối. Vui lòng xem lý do trong ứng dụng.',
      );
    } catch {
      this.logger.warn(
        'Unable to notify borrower [redacted] after loan review',
      );
    }
  }

  async notifyPendingReview(borrowerId: string) {
    try {
      await this.notifications.create(
        borrowerId,
        'Hồ sơ đang được xét duyệt',
        'Hồ sơ vay của bạn đang được xét duyệt. Bạn sẽ được thông báo khi có kết quả.',
      );
    } catch {
      this.logger.warn(
        'Unable to notify borrower [redacted] about pending loan review',
      );
    }
  }

  async openFunding(loanId: string, staffId: string) {
    const startedAt = new Date();
    const fundingSnapshot =
      await this.snapshots.fundingSnapshotFields(startedAt);
    const loan = await this.loans.findOneAndUpdate(
      // Staff routes receive the public Loan.id. Mongo's _id is an internal
      // persistence identifier and must never be used as the API contract.
      { id: loanId, status: 'FUNDING', fundingStartedAt: null },
      {
        $set: {
          status: 'FUNDING',
          fundedAmount: toDecimal128(0),
          ...fundingSnapshot,
        },
      },
      { returnDocument: 'after' },
    );

    if (!loan) {
      const current = await this.loans.findOne({ id: loanId }).exec();
      if (current?.status === 'FUNDING') return current;
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Loan is not eligible for funding.',
      });
    }

    await this.auditLogs.create({
      action: 'LOAN_FUNDING_OPENED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: loanId,
      targetType: 'LOAN',
    });

    await this.workflow.recordWorkflowEvent({
      aggregateType: 'LOAN',
      aggregateId: String(loan.id),
      eventType: 'LOAN_STATUS_CHANGED',
      actorRole: 'ADMIN',
      actorId: staffId,
      subjectId: String(loan.borrowerId),
      idempotencyKey: `status:FUNDING:${startedAt.toISOString()}`,
      occurredAt: startedAt,
      details: { fromStatus: 'APPROVED', toStatus: 'FUNDING' },
    });

    return loan;
  }
}
