import { borrowerLoanQuery } from '@modules/loan/borrower-loan.repository';
import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { Model, Types } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { Loan } from './schemas/loan.schema';
import { LoanService } from './loan.service';
import { ReschedulePreviewRequestDto } from './dto/reschedule-preview.dto';
import { SubmitRescheduleRequestDto } from './dto/submit-reschedule-request.dto';
import { RescheduleRequest } from './schemas/reschedule-request.schema';
import { Investment } from '@modules/investment/schemas/investment.schema';
import {
  outstandingOwnershipCents,
  decimalFromCents,
} from '@modules/investment/investment-ownership';
import { NotificationService } from '@modules/notification/notification.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { generateCanonicalId } from '@common/utils/id-generator';
import {
  decimalToScaledInteger,
  toDecimal128,
} from '@common/utils/decimal.util';
import { RescheduleVote } from './schemas/reschedule-vote.schema';
import {
  MAX_ADDITIONAL_PERIODS,
  addUtcMonthsClamped,
  earliestProposedDueDate,
  isValidAdditionalPeriods,
  isValidProposedDueDate,
  isWithinMaximumLoanTerm,
  proposedMaturityDate,
  selectRescheduleStartInstallment,
} from './reschedule.policy';

type OfficialInstallment = {
  installmentNumber: number;
  dueDate: string | null;
  status: 'PENDING' | 'DUE' | 'OVERDUE' | 'PAID';
  principalRemaining: number;
  interestRemaining: number;
  feesRemaining: number;
  penaltyRemaining: number;
  remainingTotal: number;
};

export type ProposedInstallment = {
  installmentNumber: number;
  dueDate: string;
  principal: number;
  interest: number;
  total: number;
};

const roundMoney = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

type VotingPosition = {
  id: string;
  investorId: string;
  amount: Types.Decimal128 | number | string;
  principalReturned?: Types.Decimal128 | number | string | null;
  refundedAmount?: Types.Decimal128 | number | string | null;
  transferredPrincipal?: Types.Decimal128 | number | string | null;
};

export function buildVotingSnapshot(positions: VotingPosition[]) {
  const byInvestor = new Map<
    string,
    { investmentIds: string[]; cents: bigint }
  >();
  for (const position of positions) {
    const cents = outstandingOwnershipCents(position);
    if (cents <= 0n) continue;
    const current = byInvestor.get(position.investorId) ?? {
      investmentIds: [],
      cents: 0n,
    };
    current.investmentIds.push(position.id);
    current.cents += cents;
    byInvestor.set(position.investorId, current);
  }
  const entries = [...byInvestor.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const totalCents = entries.reduce((sum, [, item]) => sum + item.cents, 0n);
  if (totalCents <= 0n)
    return { voters: [], totalPrincipal: Types.Decimal128.fromString('0') };
  const scale = 1_000_000_000_000n;
  let allocated = 0n;
  const voters = entries.map(([investorId, item], index) => {
    const scaledWeight =
      index === entries.length - 1
        ? scale - allocated
        : (item.cents * scale) / totalCents;
    allocated += scaledWeight;
    return {
      investorId,
      investmentIds: item.investmentIds.sort(),
      votingPrincipal: decimalFromCents(item.cents),
      votingWeight: Types.Decimal128.fromString(
        `${scaledWeight / scale}.${(scaledWeight % scale).toString().padStart(12, '0')}`,
      ),
    };
  });
  return { voters, totalPrincipal: decimalFromCents(totalCents) };
}

type ProposalTokenPayload = {
  v: 1;
  loanId: string;
  borrowerId: string;
  proposalHash: string;
  exp: number;
  requestedFirstDueDate: string;
  additionalPeriods: number;
  reason: string;
};

export function calculateRescheduledSchedule(input: {
  outstandingPrincipal: number;
  annualInterestRate: number;
  periodCount: number;
  equalPrincipal?: boolean;
  firstDueDate: Date;
  firstInstallmentNumber: number;
}): ProposedInstallment[] {
  const {
    outstandingPrincipal,
    annualInterestRate,
    periodCount,
    firstDueDate,
  } = input;
  if (
    !Number.isFinite(outstandingPrincipal) ||
    outstandingPrincipal <= 0 ||
    !Number.isFinite(annualInterestRate) ||
    annualInterestRate < 0 ||
    !Number.isInteger(periodCount) ||
    periodCount <= 0
  ) {
    throw new AppException(ErrorCode.RESCHEDULE_PROPOSAL_INVALID);
  }
  const monthlyRate = annualInterestRate / 100 / 12;
  const equalPrincipal = input.equalPrincipal ?? true;
  const payment =
    equalPrincipal || monthlyRate === 0
      ? outstandingPrincipal / periodCount
      : (outstandingPrincipal * monthlyRate) /
        (1 - Math.pow(1 + monthlyRate, -periodCount));
  let balance = roundMoney(outstandingPrincipal);
  return Array.from({ length: periodCount }, (_, index) => {
    const interest = roundMoney(balance * monthlyRate);
    const principal =
      index === periodCount - 1
        ? balance
        : Math.min(
            balance,
            roundMoney(equalPrincipal ? payment : payment - interest),
          );
    balance = roundMoney(balance - principal);
    return {
      installmentNumber: input.firstInstallmentNumber + index,
      dueDate: addUtcMonthsClamped(firstDueDate, index).toISOString(),
      principal,
      interest,
      total: roundMoney(principal + interest),
    };
  });
}

@Injectable()
export class LoanRescheduleService {
  private static readonly TOKEN_TTL_SECONDS = 15 * 60;

  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(RescheduleRequest.name)
    private readonly requests: Model<RescheduleRequest>,
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment>,
    @InjectModel(RescheduleVote.name)
    private readonly votes: Model<RescheduleVote>,
    private readonly loanService: LoanService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationService,
    @Optional()
    @InjectModel(AuditLog.name)
    private readonly auditLogs?: Model<AuditLog>,
  ) {}

  async eligibility(
    loanId: string,
    borrowerId: string,
    requestedAt = new Date(),
  ) {
    const context = await this.loadContext(loanId, borrowerId, requestedAt);
    const result = this.buildEligibility(context, requestedAt);
    const activeRequest = context.loan.activeRescheduleRequestId
      ? await this.requests
          .findOne({ id: context.loan.activeRescheduleRequestId, borrowerId })
          .select('id status votingEndsAt')
          .lean()
          .exec()
      : null;
    return {
      ...result,
      activeRequest: activeRequest
        ? {
            id: activeRequest.id,
            status: activeRequest.status,
            votingEndsAt: activeRequest.votingEndsAt,
          }
        : null,
    };
  }

  async getBorrowerRequest(
    loanId: string,
    borrowerId: string,
    requestId?: string,
  ) {
    const loan = await borrowerLoanQuery(this.loans, loanId, borrowerId)
      .select('id')
      .lean()
      .exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    const filter = requestId
      ? { id: requestId, loanId, borrowerId }
      : { loanId, borrowerId };
    const query = this.requests.findOne(filter);
    if (!requestId) query.sort({ createdAt: -1 });
    const request = await query.lean().exec();
    if (!request)
      throw new AppException(ErrorCode.RESCHEDULE_REQUEST_NOT_FOUND);
    const votes = await this.votes
      .find({ requestId: request.id })
      .select('decision votingWeight')
      .lean()
      .exec();
    const approveWeight = votes
      .filter((vote) => vote.decision === 'APPROVE')
      .reduce((sum, vote) => sum + Number(vote.votingWeight.toString()), 0);
    const rejectWeight = votes
      .filter((vote) => vote.decision === 'REJECT')
      .reduce((sum, vote) => sum + Number(vote.votingWeight.toString()), 0);
    const now = new Date();
    return {
      id: request.id,
      loanId: request.loanId,
      status: request.status,
      reason: request.reason,
      requestedFirstDueDate: request.requestedFirstDueDate,
      additionalPeriods: request.additionalPeriods,
      proposalHash: request.proposalHash,
      currency: request.currency,
      votingStartedAt: request.votingStartedAt,
      votingEndsAt: request.votingEndsAt,
      resolvedAt: request.resolvedAt,
      remainingSeconds: Math.max(
        0,
        Math.ceil(
          ((request.votingEndsAt?.getTime() ?? now.getTime()) - now.getTime()) /
            1000,
        ),
      ),
      approveWeight,
      rejectWeight,
      pendingWeight: Math.max(0, 1 - approveWeight - rejectWeight),
      currentSchedule: request.currentScheduleSnapshot.map((item) =>
        this.serializeScheduleSnapshot(item),
      ),
      proposedSchedule: request.proposedScheduleSnapshot.map((item) =>
        this.serializeScheduleSnapshot(item),
      ),
      addendumId: request.addendumId,
      applicationMessage:
        request.status === 'APPLY_FAILED'
          ? 'Hệ thống chưa thể áp dụng lịch mới và đang tự động thử lại. Lịch hiện tại vẫn có hiệu lực.'
          : null,
    };
  }

  async preview(
    loanId: string,
    borrowerId: string,
    input: ReschedulePreviewRequestDto,
    requestedAt = new Date(),
  ) {
    const context = await this.loadContext(loanId, borrowerId, requestedAt);
    const eligibility = this.buildEligibility(context, requestedAt);
    if (!eligibility.eligible) {
      throw new AppException(ErrorCode.RESCHEDULE_NOT_ELIGIBLE, {
        message: eligibility.blockedReason ?? undefined,
      });
    }
    const firstDueDate = this.parseDateOnly(input.requestedFirstDueDate);
    const originalDueDate = context.selection.startInstallment?.dueDate;
    if (
      !firstDueDate ||
      !originalDueDate ||
      !isValidProposedDueDate(requestedAt, firstDueDate, originalDueDate)
    ) {
      throw new AppException(ErrorCode.RESCHEDULE_PROPOSED_DATE_INVALID);
    }
    if (!isValidAdditionalPeriods(input.additionalPeriods)) {
      throw new AppException(ErrorCode.RESCHEDULE_ADDITIONAL_PERIODS_INVALID);
    }
    const periodCount = context.unpaid.length + input.additionalPeriods;
    if (
      !isWithinMaximumLoanTerm(
        context.loan.actualDisbursementDate!,
        firstDueDate,
        periodCount,
      )
    ) {
      throw new AppException(ErrorCode.RESCHEDULE_MAX_TERM_EXCEEDED);
    }
    const outstandingPrincipal = Number(
      context.schedule.fineractOutstanding?.principal ??
        context.schedule.actualOutstandingPrincipal ??
        context.schedule.remainingPrincipal,
    );
    const annualInterestRate = Number(
      context.loan.annualInterestRate?.toString?.() ??
        context.loan.annualInterestRate,
    );
    const proposedSchedule = calculateRescheduledSchedule({
      equalPrincipal:
        context.loan.productAmortizationType ===
        'amortizationType.equal.principal',
      outstandingPrincipal,
      annualInterestRate,
      periodCount,
      firstDueDate,
      firstInstallmentNumber:
        context.selection.startInstallment!.installmentNumber,
    });
    const currentUnpaidSchedule = context.unpaid.map((item) => ({
      installmentNumber: item.installmentNumber,
      dueDate: item.dueDate,
      status: item.status,
      principal: item.principalRemaining,
      interest: item.interestRemaining,
      fees: item.feesRemaining,
      penalty: item.penaltyRemaining,
      total: item.remainingTotal,
    }));
    const totals = proposedSchedule.reduce(
      (sum, item) => ({
        principal: roundMoney(sum.principal + item.principal),
        interest: roundMoney(sum.interest + item.interest),
        total: roundMoney(sum.total + item.total),
      }),
      { principal: 0, interest: 0, total: 0 },
    );
    const proposal = {
      loanId,
      borrowerId,
      requestedFirstDueDate: firstDueDate.toISOString(),
      additionalPeriods: input.additionalPeriods,
      reason: input.reason.trim(),
      annualInterestRate,
      outstandingPrincipal,
      legacyPenaltyOutstanding: Number(
        context.schedule.remainingPenalties ?? 0,
      ),
      proposedSchedule,
      totals,
      newMaturityDate: proposedMaturityDate(
        firstDueDate,
        periodCount,
      )!.toISOString(),
    };
    const proposalHash = createHash('sha256')
      .update(JSON.stringify(proposal))
      .digest('hex');
    const expiresAt = new Date(
      requestedAt.getTime() + LoanRescheduleService.TOKEN_TTL_SECONDS * 1000,
    );
    const tokenPayload = Buffer.from(
      JSON.stringify({
        v: 1,
        loanId,
        borrowerId,
        proposalHash,
        exp: Math.floor(expiresAt.getTime() / 1000),
        requestedFirstDueDate: input.requestedFirstDueDate,
        additionalPeriods: input.additionalPeriods,
        reason: input.reason.trim(),
      } satisfies ProposalTokenPayload),
    ).toString('base64url');
    const signature = createHmac(
      'sha256',
      this.config.getOrThrow<string>('auth.jwtSecret'),
    )
      .update(tokenPayload)
      .digest('base64url');
    const result = {
      currentUnpaidSchedule,
      proposedSchedule,
      totals,
      resultingPeriodCount: periodCount,
      newMaturityDate: proposal.newMaturityDate,
      outstandingPrincipal,
      legacyPenaltyOutstanding: proposal.legacyPenaltyOutstanding,
      annualInterestRate,
      proposalHash,
      proposalToken: `${tokenPayload}.${signature}`,
      proposalExpiresAt: expiresAt.toISOString(),
      currency: context.schedule.currency ?? 'VND',
      startInstallmentNumber:
        context.selection.startInstallment!.installmentNumber,
      unpaidPeriodCount: context.unpaid.length,
    };
    await this.audit('RESCHEDULE_PREVIEWED', borrowerId, loanId, 'SUCCESS', {
      proposalHash,
      requestedFirstDueDate: input.requestedFirstDueDate,
      additionalPeriods: input.additionalPeriods,
    });
    return result;
  }

  async submit(
    loanId: string,
    borrowerId: string,
    input: SubmitRescheduleRequestDto,
    now = new Date(),
    evidence?: { verificationReference: string | null },
  ) {
    const payload = this.verifyProposalToken(
      input.proposalToken,
      loanId,
      borrowerId,
      now,
    );
    if (
      payload.proposalHash !== input.proposalHash ||
      payload.reason !== input.reason.trim()
    ) {
      throw new AppException(ErrorCode.RESCHEDULE_PROPOSAL_TOKEN_INVALID);
    }
    const recalculated = await this.preview(
      loanId,
      borrowerId,
      {
        requestedFirstDueDate: payload.requestedFirstDueDate,
        additionalPeriods: payload.additionalPeriods,
        reason: payload.reason,
      },
      now,
    );
    if (recalculated.proposalHash !== input.proposalHash) {
      throw new AppException(ErrorCode.RESCHEDULE_PROPOSAL_STALE);
    }

    const requestId = generateCanonicalId('resreq');
    const votingEndsAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const positions = (await this.investments
      .find({
        loanId,
        status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED', 'TRANSFERRED'] },
      })
      .lean()
      .exec()) as unknown as VotingPosition[];
    const voting = buildVotingSnapshot(positions);
    if (voting.voters.length === 0)
      throw new AppException(ErrorCode.RESCHEDULE_NO_ELIGIBLE_VOTERS);

    const lock = await this.loans.updateOne(
      { id: loanId, borrowerId, activeRescheduleRequestId: null },
      { $set: { activeRescheduleRequestId: requestId } },
    );
    if (lock.modifiedCount !== 1)
      throw new AppException(ErrorCode.RESCHEDULE_REQUEST_EXISTS);

    const current = recalculated.currentUnpaidSchedule;
    const outstanding = current.reduce(
      (sum, item) => ({
        principal: sum.principal + item.principal,
        interest: sum.interest + item.interest,
        fees: sum.fees + Number(item.fees ?? 0),
        penalties: sum.penalties + Number(item.penalty ?? 0),
        total: sum.total + item.total,
      }),
      { principal: 0, interest: 0, fees: 0, penalties: 0, total: 0 },
    );
    try {
      await this.requests.create({
        id: requestId,
        loanId,
        borrowerId,
        status: 'PENDING_VOTE',
        reason: payload.reason,
        requestedFirstDueDate: new Date(payload.requestedFirstDueDate),
        additionalPeriods: payload.additionalPeriods,
        startInstallmentNumber: recalculated.startInstallmentNumber,
        unpaidPeriodCount: recalculated.unpaidPeriodCount,
        resultingPeriodCount: recalculated.resultingPeriodCount,
        currentScheduleSnapshot: current.map((item) =>
          this.scheduleSnapshot(item),
        ),
        proposedScheduleSnapshot: recalculated.proposedSchedule.map((item) =>
          this.scheduleSnapshot(item),
        ),
        outstandingSnapshot: {
          principal: toDecimal128(outstanding.principal),
          interest: toDecimal128(outstanding.interest),
          fees: toDecimal128(outstanding.fees),
          penalties: toDecimal128(outstanding.penalties),
          total: toDecimal128(outstanding.total),
        },
        eligibleVotersSnapshot: voting.voters,
        totalVotingPrincipalSnapshot: voting.totalPrincipal,
        annualInterestRateSnapshot: toDecimal128(
          recalculated.annualInterestRate,
        ),
        currency: recalculated.currency,
        proposalHash: input.proposalHash,
        snapshotAt: now,
        votingStartedAt: now,
        votingEndsAt,
        borrowerVerificationReference: evidence?.verificationReference ?? null,
        borrowerConfirmedAt: now,
        borrowerConsentStatement:
          'Tôi xác nhận và chấp thuận điện tử phương án cơ cấu tương ứng với proposalHash này.',
        borrowerConsentVersion: 'BORROWER_RESCHEDULE_CONSENT_V1',
      });
    } catch (error) {
      await this.loans.updateOne(
        { id: loanId, borrowerId, activeRescheduleRequestId: requestId },
        { $set: { activeRescheduleRequestId: null } },
      );
      throw error;
    }

    await Promise.allSettled(
      voting.voters.map((voter) =>
        this.notifyVotingOpened(requestId, loanId, voter.investorId),
      ),
    );
    await this.audit('RESCHEDULE_SUBMITTED', borrowerId, requestId, 'SUCCESS', {
      loanId,
      proposalHash: input.proposalHash,
      votingEndsAt,
    });
    return {
      id: requestId,
      loanId,
      status: 'PENDING_VOTE',
      votingStartedAt: now,
      votingEndsAt,
    };
  }

  async getVoteDetail(requestId: string, investorId: string, now = new Date()) {
    const [request, votes] = await Promise.all([
      this.requests.findOne({ id: requestId }).lean().exec(),
      this.votes.find({ requestId }).lean().exec(),
    ]);
    if (!request)
      throw new AppException(ErrorCode.RESCHEDULE_REQUEST_NOT_FOUND);
    const entitlement = request.eligibleVotersSnapshot.find(
      (item) => item.investorId === investorId,
    );
    if (!entitlement)
      throw new AppException(ErrorCode.RESCHEDULE_VOTE_NOT_ELIGIBLE);
    const ownVote =
      votes.find((vote) => vote.investorId === investorId) ?? null;
    const approveWeight = votes
      .filter((vote) => vote.decision === 'APPROVE')
      .reduce((sum, vote) => sum + Number(vote.votingWeight.toString()), 0);
    const rejectWeight = votes
      .filter((vote) => vote.decision === 'REJECT')
      .reduce((sum, vote) => sum + Number(vote.votingWeight.toString()), 0);
    const current = request.currentScheduleSnapshot.map((item) =>
      this.serializeScheduleSnapshot(item),
    );
    const proposed = request.proposedScheduleSnapshot.map((item) =>
      this.serializeScheduleSnapshot(item),
    );
    const totals = (
      items: ReturnType<LoanRescheduleService['serializeScheduleSnapshot']>[],
    ) =>
      items.reduce(
        (sum, item) => ({
          principal: sum.principal + item.principal,
          interest: sum.interest + item.interest,
          fees: sum.fees + item.fees,
          penalties: sum.penalties + item.penalties,
          total: sum.total + item.total,
        }),
        { principal: 0, interest: 0, fees: 0, penalties: 0, total: 0 },
      );
    return {
      requestId: request.id,
      loanId: request.loanId,
      status: request.status,
      reason: request.reason,
      proposalHash: request.proposalHash,
      currency: request.currency,
      votingStartedAt: request.votingStartedAt,
      votingEndsAt: request.votingEndsAt,
      remainingSeconds: Math.max(
        0,
        Math.ceil(
          ((request.votingEndsAt?.getTime() ?? now.getTime()) - now.getTime()) /
            1000,
        ),
      ),
      currentSchedule: current,
      proposedSchedule: proposed,
      currentTotals: totals(current),
      proposedTotals: totals(proposed),
      currentMaturityDate: current.at(-1)?.dueDate ?? null,
      proposedMaturityDate: proposed.at(-1)?.dueDate ?? null,
      approveWeight,
      rejectWeight,
      pendingWeight: Math.max(0, 1 - approveWeight - rejectWeight),
      voter: {
        votingPrincipal: Number(entitlement.votingPrincipal.toString()),
        votingWeight: Number(entitlement.votingWeight.toString()),
        decision: ownVote?.decision ?? null,
        votedAt: ownVote?.votedAt ?? null,
      },
    };
  }

  async castVote(
    requestId: string,
    investorId: string,
    decision: 'APPROVE' | 'REJECT',
    evidence: {
      verificationReference: string | null;
      ipAddress: string | null;
      userAgent: string | null;
    },
    now = new Date(),
  ) {
    try {
      const request = await this.requests.findOne({ id: requestId }).exec();
      if (!request)
        throw new AppException(ErrorCode.RESCHEDULE_REQUEST_NOT_FOUND);
      const existing = await this.votes
        .findOne({ requestId, investorId })
        .exec();
      if (existing) {
        if (existing.decision !== decision)
          throw new AppException(ErrorCode.RESCHEDULE_VOTE_ALREADY_CAST);
        return this.getVoteDetail(requestId, investorId, now);
      }
      if (
        request.status !== 'PENDING_VOTE' ||
        !request.votingEndsAt ||
        request.votingEndsAt.getTime() <= now.getTime()
      ) {
        throw new AppException(ErrorCode.RESCHEDULE_VOTING_CLOSED);
      }
      const entitlement = request.eligibleVotersSnapshot.find(
        (item) => item.investorId === investorId,
      );
      if (!entitlement)
        throw new AppException(ErrorCode.RESCHEDULE_VOTE_NOT_ELIGIBLE);
      const consentStatement =
        decision === 'APPROVE'
          ? 'Tôi đồng ý phương án cơ cấu và chấp thuận điện tử phụ lục tương ứng với proposalHash này.'
          : 'Tôi từ chối phương án cơ cấu tương ứng với proposalHash này.';
      await this.votes.create({
        requestId,
        loanId: request.loanId,
        investorId,
        investmentId: entitlement.investmentIds[0],
        decision,
        votingPrincipalSnapshot: entitlement.votingPrincipal,
        votingWeight: entitlement.votingWeight,
        proposalHash: request.proposalHash,
        consentStatement,
        consentVersion: 'RESCHEDULE_VOTE_CONSENT_V1',
        verificationReference: evidence.verificationReference,
        ipAddress: evidence.ipAddress,
        userAgent: evidence.userAgent,
        votedAt: now,
      });
      const allVotes = await this.votes.find({ requestId }).lean().exec();
      const scale = 1_000_000_000_000n;
      const approve = allVotes
        .filter((vote) => vote.decision === 'APPROVE')
        .reduce(
          (sum, vote) => sum + decimalToScaledInteger(vote.votingWeight, 12),
          0n,
        );
      const reject = allVotes
        .filter((vote) => vote.decision === 'REJECT')
        .reduce(
          (sum, vote) => sum + decimalToScaledInteger(vote.votingWeight, 12),
          0n,
        );
      const resolvedStatus =
        approve * 2n > scale
          ? 'APPROVED'
          : reject * 2n > scale
            ? 'REJECTED'
            : null;
      if (resolvedStatus) {
        const resolved = await this.requests.updateOne(
          { id: requestId, status: 'PENDING_VOTE' },
          {
            $set: {
              status: resolvedStatus,
              resolvedAt: now,
              ...(resolvedStatus === 'APPROVED'
                ? { approvedAt: now }
                : { rejectedAt: now }),
            },
          },
        );
        if (resolved.modifiedCount === 1)
          await this.audit(
            'RESCHEDULE_VOTE_RESOLVED',
            null,
            requestId,
            'SUCCESS',
            {
              loanId: request.loanId,
              status: resolvedStatus,
              resolution: 'EARLY_MAJORITY',
            },
          );
      }
      await this.audit(
        'RESCHEDULE_VOTE_CAST',
        investorId,
        requestId,
        'SUCCESS',
        {
          loanId: request.loanId,
          decision,
          proposalHash: request.proposalHash,
        },
      );
    } catch (error) {
      if ((error as { code?: number })?.code !== 11000) throw error;
      const existing = await this.votes
        .findOne({ requestId, investorId })
        .exec();
      if (!existing || existing.decision !== decision)
        throw new AppException(ErrorCode.RESCHEDULE_VOTE_ALREADY_CAST);
    }
    return this.getVoteDetail(requestId, investorId, now);
  }

  private async notifyVotingOpened(
    requestId: string,
    loanId: string,
    investorId: string,
  ) {
    const args = [
      `reschedule-vote-opened:${requestId}:${investorId}`,
      investorId,
      'Biểu quyết cơ cấu lịch trả nợ',
      'Một khoản vay bạn đầu tư đang đề nghị cơ cấu lịch trả nợ. Phiên biểu quyết kéo dài 48 giờ.',
      'RESCHEDULE_VOTE',
      { rescheduleRequestId: requestId, loanId, action: 'RESCHEDULE_VOTE' },
    ] as const;
    try {
      return await this.notifications.createOnce(...args);
    } catch {
      return this.notifications.createOnce(...args);
    }
  }

  private async audit(
    action: string,
    actorUserId: string | null,
    targetId: string,
    result: string,
    metadata: Record<string, unknown>,
  ) {
    if (!this.auditLogs) return;
    try {
      await this.auditLogs.create({
        actorUserId,
        action,
        targetType: 'RESCHEDULE_REQUEST',
        targetId,
        result,
        correlationId: String(metadata.loanId ?? targetId),
        metadata,
      });
    } catch {
      // Audit storage must not turn a valid borrower/investor action into a duplicate retry.
    }
  }

  private verifyProposalToken(
    token: string,
    loanId: string,
    borrowerId: string,
    now: Date,
  ): ProposalTokenPayload {
    const [encoded, suppliedSignature, ...rest] = token.split('.');
    if (!encoded || !suppliedSignature || rest.length > 0)
      throw new AppException(ErrorCode.RESCHEDULE_PROPOSAL_TOKEN_INVALID);
    const expected = createHmac(
      'sha256',
      this.config.getOrThrow<string>('auth.jwtSecret'),
    )
      .update(encoded)
      .digest();
    let supplied: Buffer;
    try {
      supplied = Buffer.from(suppliedSignature, 'base64url');
    } catch {
      throw new AppException(ErrorCode.RESCHEDULE_PROPOSAL_TOKEN_INVALID);
    }
    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    ) {
      throw new AppException(ErrorCode.RESCHEDULE_PROPOSAL_TOKEN_INVALID);
    }
    let payload: ProposalTokenPayload;
    try {
      payload = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as ProposalTokenPayload;
    } catch {
      throw new AppException(ErrorCode.RESCHEDULE_PROPOSAL_TOKEN_INVALID);
    }
    if (
      payload.v !== 1 ||
      payload.loanId !== loanId ||
      payload.borrowerId !== borrowerId ||
      !payload.proposalHash ||
      !payload.requestedFirstDueDate ||
      !Number.isInteger(payload.additionalPeriods)
    ) {
      throw new AppException(ErrorCode.RESCHEDULE_PROPOSAL_TOKEN_INVALID);
    }
    if (payload.exp <= Math.floor(now.getTime() / 1000))
      throw new AppException(ErrorCode.RESCHEDULE_PROPOSAL_EXPIRED);
    return payload;
  }

  private scheduleSnapshot(item: {
    installmentNumber: number;
    dueDate: string | null;
    principal: number;
    interest: number;
    total: number;
    fees?: number;
    penalty?: number;
    status?: string;
  }) {
    return {
      installmentNumber: item.installmentNumber,
      dueDate: new Date(item.dueDate!),
      principal: toDecimal128(item.principal),
      interest: toDecimal128(item.interest),
      fees: toDecimal128(item.fees ?? 0),
      penalties: toDecimal128(item.penalty ?? 0),
      total: toDecimal128(item.total),
      status: item.status ?? null,
    };
  }

  private serializeScheduleSnapshot(item: {
    installmentNumber: number;
    dueDate: Date;
    principal: Types.Decimal128;
    interest: Types.Decimal128;
    fees: Types.Decimal128;
    penalties: Types.Decimal128;
    total: Types.Decimal128;
    status: string | null;
  }) {
    return {
      installmentNumber: item.installmentNumber,
      dueDate: item.dueDate.toISOString(),
      principal: Number(item.principal.toString()),
      interest: Number(item.interest.toString()),
      fees: Number(item.fees.toString()),
      penalties: Number(item.penalties.toString()),
      total: Number(item.total.toString()),
      status: item.status,
    };
  }

  private buildEligibility(
    context: Awaited<ReturnType<LoanRescheduleService['loadContext']>>,
    requestedAt: Date,
  ) {
    const { loan, schedule, unpaid, selection } = context;
    const firstAllowed = earliestProposedDueDate(
      requestedAt,
      selection.startInstallment?.dueDate,
    );
    let maxAdditionalPeriods = 0;
    if (loan.actualDisbursementDate && unpaid.length > 0) {
      for (let value = 0; value <= MAX_ADDITIONAL_PERIODS; value += 1) {
        if (
          isWithinMaximumLoanTerm(
            loan.actualDisbursementDate,
            firstAllowed,
            unpaid.length + value,
          )
        ) {
          maxAdditionalPeriods = value;
        }
      }
    }
    const basePlanWithinTerm =
      Boolean(loan.actualDisbursementDate) &&
      unpaid.length > 0 &&
      isWithinMaximumLoanTerm(
        loan.actualDisbursementDate!,
        firstAllowed,
        unpaid.length,
      );
    const blockedReason = loan.activeRescheduleRequestId
      ? 'OPEN_REQUEST_EXISTS'
      : !loan.actualDisbursementDate
        ? 'DISBURSEMENT_DATE_UNAVAILABLE'
        : !selection.eligible
          ? selection.reason
          : !basePlanWithinTerm
            ? 'MAX_TERM_EXCEEDED'
            : null;
    return {
      eligible: blockedReason === null,
      blockedReason,
      startInstallment: selection.startInstallment
        ? {
            installmentNumber: selection.startInstallment.installmentNumber,
            dueDate: selection.startInstallment.dueDate.toISOString(),
            status: selection.startInstallment.status,
          }
        : null,
      earliestAllowedDate: firstAllowed.toISOString(),
      unpaidPeriodCount: unpaid.length,
      maxAdditionalPeriods,
      currentMaturityDate: this.lastDueDate(
        schedule.installments as OfficialInstallment[],
      ),
    };
  }

  private async loadContext(
    loanId: string,
    borrowerId: string,
    requestedAt: Date,
  ) {
    const loan = await borrowerLoanQuery(this.loans, loanId, borrowerId).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (!['ACTIVE', 'OVERDUE'].includes(loan.status))
      throw new AppException(ErrorCode.LOAN_NOT_ACTIVE);
    const schedule: any = await this.loanService.getOfficialRepaymentSchedule(
      loanId,
      borrowerId,
    );
    const installments = (schedule.installments ?? []) as OfficialInstallment[];
    const unpaid = installments.filter(
      (item) => item.status !== 'PAID' && item.remainingTotal > 0,
    );
    const selection = selectRescheduleStartInstallment(
      unpaid
        .filter((item) => item.dueDate)
        .map((item) => ({
          installmentNumber: item.installmentNumber,
          dueDate: new Date(item.dueDate!),
          status: item.status,
        })),
      requestedAt,
    );
    return { loan, schedule, unpaid, selection };
  }

  private lastDueDate(installments: OfficialInstallment[]): string | null {
    return (
      installments
        .map((item) => item.dueDate)
        .filter((value): value is string => Boolean(value))
        .sort()
        .at(-1) ?? null
    );
  }

  private parseDateOnly(value: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}(?:T00:00:00(?:\.000)?Z)?$/.test(value))
      return null;
    const parsed = new Date(
      value.length === 10 ? `${value}T00:00:00.000Z` : value,
    );
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
}
