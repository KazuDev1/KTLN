import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash } from 'crypto';
import { decimalToScaledInteger } from '@common/utils/decimal.util';
import { NotificationService } from '@modules/notification/notification.service';
import { Loan } from './schemas/loan.schema';
import { RescheduleRequest } from './schemas/reschedule-request.schema';
import { RescheduleVote } from './schemas/reschedule-vote.schema';
import { generateCanonicalId } from '@common/utils/id-generator';
import { FineractService } from '@modules/fineract/fineract.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';

const VOTE_SCALE = 1_000_000_000_000n;
const MAX_APPLY_ATTEMPTS = 8;

@Injectable()
export class RescheduleResolutionService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(RescheduleResolutionService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @InjectModel(RescheduleRequest.name)
    private readonly requests: Model<RescheduleRequest>,
    @InjectModel(RescheduleVote.name)
    private readonly votes: Model<RescheduleVote>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly notifications: NotificationService,
    private readonly fineract: FineractService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.runWorker(), 15_000);
    this.timer.unref?.();
    void this.runWorker();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async runWorker(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      await this.closeExpiredVotingSessions(now);
      await this.finalizeRejectedRequests();
      await this.applyApprovedRequests(now);
    } catch {
      this.logger.error('Reschedule resolution reconciliation failed');
    } finally {
      this.running = false;
    }
  }

  async closeExpiredVotingSessions(now = new Date()) {
    const candidates = await this.requests
      .find({
        status: 'PENDING_VOTE',
        votingEndsAt: { $ne: null, $lte: now },
      })
      .select('id')
      .limit(100)
      .lean()
      .exec();
    for (const candidate of candidates) {
      const allVotes = await this.votes
        .find({ requestId: candidate.id })
        .lean()
        .exec();
      const approve = allVotes
        .filter((vote) => vote.decision === 'APPROVE')
        .reduce(
          (sum, vote) => sum + decimalToScaledInteger(vote.votingWeight, 12),
          0n,
        );
      const status = approve * 2n > VOTE_SCALE ? 'APPROVED' : 'REJECTED';
      const update =
        status === 'APPROVED'
          ? { status, resolvedAt: now, approvedAt: now }
          : { status, resolvedAt: now, rejectedAt: now };
      const resolved = await this.requests
        .updateOne(
          {
            id: candidate.id,
            status: 'PENDING_VOTE',
            votingEndsAt: { $lte: now },
          },
          { $set: update },
        )
        .exec();
      if (resolved.modifiedCount === 1)
        await this.writeAudit('RESCHEDULE_VOTE_RESOLVED', candidate.id, {
          status,
          resolution: 'VOTING_EXPIRED',
        });
    }
  }

  async finalizeRejectedRequests() {
    const rejected = await this.requests
      .find({ status: 'REJECTED' })
      .limit(100)
      .exec();
    for (const request of rejected) {
      const released = await this.loans
        .updateOne(
          { id: request.loanId, activeRescheduleRequestId: request.id },
          { $set: { activeRescheduleRequestId: null } },
        )
        .exec();
      if (released.modifiedCount === 0) continue;
      const recipients = new Set([
        request.borrowerId,
        ...request.eligibleVotersSnapshot.map((voter) => voter.investorId),
      ]);
      await Promise.all(
        [...recipients].map((userId) =>
          this.notifications.createOnce(
            `reschedule-rejected:${request.id}:${userId}`,
            userId,
            'Yêu cầu cơ cấu không được chấp thuận',
            'Lịch trả nợ hiện tại được giữ nguyên do phương án cơ cấu không đạt ngưỡng biểu quyết.',
            'RESCHEDULE_RESULT',
            {
              rescheduleRequestId: request.id,
              loanId: request.loanId,
              status: 'REJECTED',
            },
          ),
        ),
      );
    }
  }

  async applyApprovedRequests(now = new Date()) {
    const candidates = await this.requests
      .find({
        $or: [
          { status: 'APPROVED' },
          {
            status: 'APPLY_FAILED',
            $and: [
              {
                $or: [
                  { applyAttemptCount: { $lt: MAX_APPLY_ATTEMPTS } },
                  { applyAttemptCount: { $exists: false } },
                ],
              },
              {
                $or: [
                  { nextApplyAttemptAt: { $lte: now } },
                  { nextApplyAttemptAt: null },
                ],
              },
            ],
          },
        ],
      })
      .limit(20)
      .exec();
    for (const candidate of candidates) {
      const retrying = candidate.status === 'APPLY_FAILED';
      const claimed = await this.requests
        .updateOne(
          { id: candidate.id, status: candidate.status },
          {
            $set: {
              status: 'APPLYING',
              fineractError: null,
              nextApplyAttemptAt: null,
            },
            $inc: { applyAttemptCount: 1 },
          },
        )
        .exec();
      if (claimed.modifiedCount !== 1) continue;
      try {
        if (retrying)
          await this.writeAudit('RESCHEDULE_APPLY_RETRIED', candidate.id, {
            attempt: Number(candidate.applyAttemptCount ?? 0) + 1,
          });
        const addendum = await this.ensureAddendum(candidate, now);
        const loan = await this.loans.findOne({ id: candidate.loanId }).exec();
        if (!loan?.fineractLoanId)
          throw new Error('Loan has no Fineract loan id');
        let fineractRequestId = candidate.fineractRequestId;
        if (!fineractRequestId) {
          const created = await this.fineract.createLoanReschedule({
            loanId: String(loan.fineractLoanId),
            submittedOnDate: this.dateOnly(now),
            rescheduleFromDate: this.dateOnly(
              candidate.currentScheduleSnapshot[0].dueDate,
            ),
            adjustedDueDate: this.dateOnly(candidate.requestedFirstDueDate),
            extraTerms: candidate.additionalPeriods,
            recalculateInterest: true,
            rescheduleReasonId: this.fineract.getLoanRescheduleReasonId(),
            rescheduleReasonComment: `${candidate.reason} [correlation:${candidate.id}]`,
            correlationKey: candidate.id,
            proposedSchedule: this.schedule(candidate.proposedScheduleSnapshot),
          });
          fineractRequestId = created.resourceId;
          await this.requests
            .updateOne(
              { id: candidate.id, status: 'APPLYING' },
              {
                $set: {
                  fineractRequestId,
                  fineractStatus: 'CREATED',
                  addendumId: addendum.id,
                },
              },
            )
            .exec();
        }
        const preview =
          await this.fineract.previewLoanReschedule(fineractRequestId);
        this.assertScheduleMatches(candidate.proposedScheduleSnapshot, preview);
        const fineractRequest =
          await this.fineract.getLoanReschedule(fineractRequestId);
        if (!this.isApprovedFineractRequest(fineractRequest)) {
          await this.fineract.approveLoanReschedule(
            fineractRequestId,
            this.dateOnly(now),
          );
        }
        const official = await this.fineract.getLoan(
          String(loan.fineractLoanId),
        );
        this.assertScheduleMatches(
          candidate.proposedScheduleSnapshot,
          official,
        );
        const updatedLoan = await this.loans
          .updateOne(
            { id: candidate.loanId, activeRescheduleRequestId: candidate.id },
            {
              $set: {
                status: 'ACTIVE',
                lastRescheduledAt: now,
                lastRescheduleRequestId: candidate.id,
                activeRescheduleRequestId: null,
              },
              $inc: { rescheduleCount: 1 },
            },
          )
          .exec();
        if (updatedLoan.modifiedCount !== 1) {
          const alreadyApplied = await this.loans.exists({
            id: candidate.loanId,
            status: 'ACTIVE',
            lastRescheduleRequestId: candidate.id,
          });
          if (!alreadyApplied) throw new Error('Loan reschedule lock was lost');
        }
        await this.requests
          .updateOne(
            { id: candidate.id, status: 'APPLYING' },
            {
              $set: {
                status: 'APPLIED',
                fineractStatus: 'APPROVED',
                addendumId: addendum.id,
                resolvedAt: candidate.resolvedAt ?? now,
              },
            },
          )
          .exec();
        await this.writeAudit('RESCHEDULE_APPLIED', candidate.id, {
          loanId: candidate.loanId,
          fineractRequestId,
          addendumId: addendum.id,
        });
        await this.notifyApplied(candidate);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const attempt = Number(candidate.applyAttemptCount ?? 0) + 1;
        const delayMinutes = Math.min(60, 2 ** Math.min(attempt, 6));
        const nextApplyAttemptAt =
          attempt < MAX_APPLY_ATTEMPTS
            ? new Date(now.getTime() + delayMinutes * 60_000)
            : null;
        await this.requests
          .updateOne(
            { id: candidate.id, status: 'APPLYING' },
            {
              $set: {
                status: 'APPLY_FAILED',
                fineractError: message.slice(0, 1000),
                nextApplyAttemptAt,
              },
            },
          )
          .exec();
        await this.writeAudit('RESCHEDULE_APPLY_FAILED', candidate.id, {
          loanId: candidate.loanId,
          attempt,
          nextApplyAttemptAt,
          error: message.slice(0, 1000),
        });
        this.logger.warn(
          'Could not apply reschedule request [redacted]: [redacted]',
        );
      }
    }
  }

  private async ensureAddendum(request: RescheduleRequest, now: Date) {
    const readAddendum = async () =>
      (
        await this.requests
          .findOne({ id: request.id })
          .select('+addendum')
          .exec()
      )?.addendum;
    const existing = await readAddendum();
    if (existing) return existing;
    const votes = await this.votes
      .find({ requestId: request.id })
      .sort({ votedAt: 1 })
      .lean()
      .exec();
    const contentSnapshot = {
      version: 'RESCHEDULE_ADDENDUM_V1',
      requestId: request.id,
      loanId: request.loanId,
      proposalHash: request.proposalHash,
      result: 'APPROVED',
      resolvedAt: request.resolvedAt,
      currentSchedule: this.schedule(request.currentScheduleSnapshot),
      proposedSchedule: this.schedule(request.proposedScheduleSnapshot),
      voterSnapshot: request.eligibleVotersSnapshot.map((v) => ({
        investorId: v.investorId,
        investmentIds: v.investmentIds,
        votingPrincipal: v.votingPrincipal.toString(),
        votingWeight: v.votingWeight.toString(),
      })),
      borrowerConsent: {
        userId: request.borrowerId,
        proposalHash: request.proposalHash,
        statement: request.borrowerConsentStatement,
        version: request.borrowerConsentVersion,
        confirmedAt: request.borrowerConfirmedAt,
        verificationReference: request.borrowerVerificationReference,
      },
      votes: votes.map((vote) => ({
        userId: vote.investorId,
        decision: vote.decision,
        proposalHash: vote.proposalHash,
        statement: vote.consentStatement,
        version: vote.consentVersion,
        votedAt: vote.votedAt,
        verificationReference: vote.verificationReference,
        ipAddress: vote.ipAddress,
        userAgent: vote.userAgent,
      })),
    };
    const documentHash = createHash('sha256')
      .update(JSON.stringify(contentSnapshot))
      .digest('hex');
    const addendum = {
      id: generateCanonicalId('resadd'),
      requestId: request.id,
      loanId: request.loanId,
      version: 'RESCHEDULE_ADDENDUM_V1',
      proposalHash: request.proposalHash,
      documentHash,
      contentSnapshot,
      generatedAt: now,
    };
    const write = await this.requests
      .updateOne(
        { id: request.id, addendum: { $exists: false } },
        { $set: { addendum } },
      )
      .exec();
    if (!write.modifiedCount) {
      const raced = await readAddendum();
      if (!raced) throw new Error('Reschedule request missing its addendum');
      return raced;
    }
    await this.auditLogs.create({
      actorUserId: null,
      action: 'RESCHEDULE_ADDENDUM_GENERATED',
      targetType: 'RESCHEDULE_ADDENDUM',
      targetId: addendum.id,
      result: 'SUCCESS',
      correlationId: request.id,
      metadata: {
        loanId: request.loanId,
        proposalHash: request.proposalHash,
        documentHash,
        version: addendum.version,
      },
    });
    return addendum;
  }

  private schedule(items: any[]) {
    return items.map((item) => ({
      installmentNumber: Number(item.installmentNumber ?? item.period),
      dueDate: this.normalizedDate(item.dueDate),
      principal: Number(item.principal?.toString?.() ?? item.principalDue ?? 0),
      interest: Number(item.interest?.toString?.() ?? item.interestDue ?? 0),
      total: Number(item.total?.toString?.() ?? item.totalDueForPeriod ?? 0),
    }));
  }

  private assertScheduleMatches(expected: any[], response: any) {
    const periods =
      response?.repaymentSchedule?.periods ?? response?.periods ?? [];
    const actual = this.schedule(
      periods.filter(
        (item: any) =>
          item.installmentNumber != null || Number(item.period) > 0,
      ),
    );
    const wanted = this.schedule(expected);
    if (
      actual.length !== wanted.length ||
      actual.some(
        (item, index) =>
          this.dateOnly(item.dueDate) !==
            this.dateOnly(wanted[index].dueDate) ||
          Math.abs(item.principal - wanted[index].principal) > 1 ||
          Math.abs(item.interest - wanted[index].interest) > 1,
      )
    ) {
      throw new Error(
        'Fineract repayment schedule differs from approved snapshot',
      );
    }
  }

  private dateOnly(value: Date | string) {
    return new Date(value).toISOString().slice(0, 10);
  }

  private isApprovedFineractRequest(request: any) {
    const status =
      request?.status?.code ?? request?.status?.value ?? request?.status ?? '';
    return String(status).toUpperCase().includes('APPROV');
  }

  private normalizedDate(value: Date | string | number[]) {
    if (Array.isArray(value)) {
      return new Date(Date.UTC(value[0], value[1] - 1, value[2])).toISOString();
    }
    return new Date(value).toISOString();
  }

  private async notifyApplied(request: RescheduleRequest) {
    const recipients = new Set([
      request.borrowerId,
      ...request.eligibleVotersSnapshot.map((v) => v.investorId),
    ]);
    await Promise.all(
      [...recipients].map((userId) =>
        this.notifications.createOnce(
          `reschedule-applied:${request.id}:${userId}`,
          userId,
          'Cơ cấu lịch trả nợ đã được áp dụng',
          'Phương án được thông qua và lịch trả nợ mới đã được áp dụng thành công.',
          'RESCHEDULE_RESULT',
          {
            rescheduleRequestId: request.id,
            loanId: request.loanId,
            status: 'APPLIED',
          },
        ),
      ),
    );
  }

  private async writeAudit(
    action: string,
    requestId: string,
    metadata: Record<string, unknown>,
  ) {
    if (typeof this.auditLogs?.create !== 'function') return;
    try {
      await this.auditLogs.create({
        actorUserId: null,
        action,
        targetType: 'RESCHEDULE_REQUEST',
        targetId: requestId,
        result: action.endsWith('_FAILED') ? 'FAILED' : 'SUCCESS',
        correlationId: requestId,
        metadata,
      });
    } catch {
      this.logger.warn('Could not write [redacted] audit for [redacted]');
    }
  }
}
