import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, createHmac } from 'crypto';
import { Model } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { Loan } from './schemas/loan.schema';
import { LoanService } from './loan.service';
import { ReschedulePreviewRequestDto } from './dto/reschedule-preview.dto';
import {
  MAX_ADDITIONAL_PERIODS, addUtcMonthsClamped, earliestProposedDueDate,
  isValidAdditionalPeriods, isValidProposedDueDate, isWithinMaximumLoanTerm,
  proposedMaturityDate, selectRescheduleStartInstallment,
} from './reschedule.policy';

type OfficialInstallment = {
  installmentNumber: number; dueDate: string | null;
  status: 'PENDING' | 'DUE' | 'OVERDUE' | 'PAID';
  principalRemaining: number; interestRemaining: number; feesRemaining: number;
  penaltyRemaining: number; remainingTotal: number;
};

export type ProposedInstallment = {
  installmentNumber: number; dueDate: string; principal: number; interest: number; total: number;
};

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function calculateRescheduledSchedule(input: {
  outstandingPrincipal: number; annualInterestRate: number; periodCount: number;
  firstDueDate: Date; firstInstallmentNumber: number;
}): ProposedInstallment[] {
  const { outstandingPrincipal, annualInterestRate, periodCount, firstDueDate } = input;
  if (!Number.isFinite(outstandingPrincipal) || outstandingPrincipal <= 0 ||
      !Number.isFinite(annualInterestRate) || annualInterestRate < 0 ||
      !Number.isInteger(periodCount) || periodCount <= 0) {
    throw new AppException(ErrorCode.RESCHEDULE_PROPOSAL_INVALID);
  }
  const monthlyRate = annualInterestRate / 100 / 12;
  const payment = monthlyRate === 0
    ? outstandingPrincipal / periodCount
    : outstandingPrincipal * monthlyRate / (1 - Math.pow(1 + monthlyRate, -periodCount));
  let balance = roundMoney(outstandingPrincipal);
  return Array.from({ length: periodCount }, (_, index) => {
    const interest = roundMoney(balance * monthlyRate);
    const principal = index === periodCount - 1
      ? balance : Math.min(balance, roundMoney(payment - interest));
    balance = roundMoney(balance - principal);
    return {
      installmentNumber: input.firstInstallmentNumber + index,
      dueDate: addUtcMonthsClamped(firstDueDate, index).toISOString(),
      principal, interest, total: roundMoney(principal + interest),
    };
  });
}

@Injectable()
export class LoanRescheduleService {
  private static readonly TOKEN_TTL_SECONDS = 15 * 60;

  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    private readonly loanService: LoanService,
    private readonly config: ConfigService,
  ) {}

  async eligibility(loanId: string, borrowerId: string, requestedAt = new Date()) {
    const context = await this.loadContext(loanId, borrowerId, requestedAt);
    return this.buildEligibility(context, requestedAt);
  }

  async preview(loanId: string, borrowerId: string, input: ReschedulePreviewRequestDto, requestedAt = new Date()) {
    const context = await this.loadContext(loanId, borrowerId, requestedAt);
    const eligibility = this.buildEligibility(context, requestedAt);
    if (!eligibility.eligible) {
      throw new AppException(ErrorCode.RESCHEDULE_NOT_ELIGIBLE, { message: eligibility.blockedReason ?? undefined });
    }
    const firstDueDate = this.parseDateOnly(input.requestedFirstDueDate);
    if (!firstDueDate || !isValidProposedDueDate(requestedAt, firstDueDate)) {
      throw new AppException(ErrorCode.RESCHEDULE_PROPOSED_DATE_INVALID);
    }
    if (!isValidAdditionalPeriods(input.additionalPeriods)) {
      throw new AppException(ErrorCode.RESCHEDULE_ADDITIONAL_PERIODS_INVALID);
    }
    const periodCount = context.unpaid.length + input.additionalPeriods;
    if (!isWithinMaximumLoanTerm(context.loan.actualDisbursementDate!, firstDueDate, periodCount)) {
      throw new AppException(ErrorCode.RESCHEDULE_MAX_TERM_EXCEEDED);
    }
    const outstandingPrincipal = Number(context.schedule.fineractOutstanding?.principal ??
      context.schedule.actualOutstandingPrincipal ?? context.schedule.remainingPrincipal);
    const annualInterestRate = Number(context.loan.annualInterestRate?.toString?.() ?? context.loan.annualInterestRate);
    const proposedSchedule = calculateRescheduledSchedule({
      outstandingPrincipal, annualInterestRate, periodCount, firstDueDate,
      firstInstallmentNumber: context.selection.startInstallment!.installmentNumber,
    });
    const currentUnpaidSchedule = context.unpaid.map((item) => ({
      installmentNumber: item.installmentNumber, dueDate: item.dueDate, status: item.status,
      principal: item.principalRemaining, interest: item.interestRemaining,
      fees: item.feesRemaining, penalty: item.penaltyRemaining, total: item.remainingTotal,
    }));
    const totals = proposedSchedule.reduce((sum, item) => ({
      principal: roundMoney(sum.principal + item.principal),
      interest: roundMoney(sum.interest + item.interest),
      total: roundMoney(sum.total + item.total),
    }), { principal: 0, interest: 0, total: 0 });
    const proposal = {
      loanId, borrowerId, requestedFirstDueDate: firstDueDate.toISOString(),
      additionalPeriods: input.additionalPeriods, reason: input.reason.trim(), annualInterestRate,
      outstandingPrincipal, legacyPenaltyOutstanding: Number(context.schedule.remainingPenalties ?? 0),
      proposedSchedule, totals, newMaturityDate: proposedMaturityDate(firstDueDate, periodCount)!.toISOString(),
    };
    const proposalHash = createHash('sha256').update(JSON.stringify(proposal)).digest('hex');
    const expiresAt = new Date(requestedAt.getTime() + LoanRescheduleService.TOKEN_TTL_SECONDS * 1000);
    const tokenPayload = Buffer.from(JSON.stringify({
      v: 1, loanId, borrowerId, proposalHash, exp: Math.floor(expiresAt.getTime() / 1000),
    })).toString('base64url');
    const signature = createHmac('sha256', this.config.getOrThrow<string>('auth.jwtSecret'))
      .update(tokenPayload).digest('base64url');
    return {
      currentUnpaidSchedule, proposedSchedule, totals, resultingPeriodCount: periodCount,
      newMaturityDate: proposal.newMaturityDate, outstandingPrincipal,
      legacyPenaltyOutstanding: proposal.legacyPenaltyOutstanding, annualInterestRate,
      proposalHash, proposalToken: `${tokenPayload}.${signature}`,
      proposalExpiresAt: expiresAt.toISOString(),
    };
  }

  private buildEligibility(context: Awaited<ReturnType<LoanRescheduleService['loadContext']>>, requestedAt: Date) {
    const { loan, schedule, unpaid, selection } = context;
    const firstAllowed = earliestProposedDueDate(requestedAt);
    let maxAdditionalPeriods = 0;
    if (loan.actualDisbursementDate && unpaid.length > 0) {
      for (let value = 0; value <= MAX_ADDITIONAL_PERIODS; value += 1) {
        if (isWithinMaximumLoanTerm(loan.actualDisbursementDate, firstAllowed, unpaid.length + value)) {
          maxAdditionalPeriods = value;
        }
      }
    }
    const basePlanWithinTerm = Boolean(loan.actualDisbursementDate) && unpaid.length > 0 &&
      isWithinMaximumLoanTerm(loan.actualDisbursementDate!, firstAllowed, unpaid.length);
    const blockedReason = loan.activeRescheduleRequestId ? 'OPEN_REQUEST_EXISTS'
      : !loan.actualDisbursementDate ? 'DISBURSEMENT_DATE_UNAVAILABLE'
      : !selection.eligible ? selection.reason
      : !basePlanWithinTerm ? 'MAX_TERM_EXCEEDED'
      : null;
    return {
      eligible: blockedReason === null, blockedReason,
      startInstallment: selection.startInstallment ? {
        installmentNumber: selection.startInstallment.installmentNumber,
        dueDate: selection.startInstallment.dueDate.toISOString(), status: selection.startInstallment.status,
      } : null,
      earliestAllowedDate: firstAllowed.toISOString(), unpaidPeriodCount: unpaid.length,
      maxAdditionalPeriods,
      currentMaturityDate: this.lastDueDate(schedule.installments as OfficialInstallment[]),
    };
  }

  private async loadContext(loanId: string, borrowerId: string, requestedAt: Date) {
    const loan = await this.loans.findOne({ id: loanId, borrowerId }).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (!['ACTIVE', 'RESCHEDULED', 'OVERDUE'].includes(loan.status)) throw new AppException(ErrorCode.LOAN_NOT_ACTIVE);
    const schedule: any = await this.loanService.getOfficialRepaymentSchedule(loanId, borrowerId);
    const installments = (schedule.installments ?? []) as OfficialInstallment[];
    const unpaid = installments.filter((item) => item.status !== 'PAID' && item.remainingTotal > 0);
    const selection = selectRescheduleStartInstallment(unpaid.filter((item) => item.dueDate).map((item) => ({
      installmentNumber: item.installmentNumber, dueDate: new Date(item.dueDate!), status: item.status,
    })), requestedAt);
    return { loan, schedule, unpaid, selection };
  }

  private lastDueDate(installments: OfficialInstallment[]): string | null {
    return installments.map((item) => item.dueDate).filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;
  }

  private parseDateOnly(value: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}(?:T00:00:00(?:\.000)?Z)?$/.test(value)) return null;
    const parsed = new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
}
