import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { FineractService } from '@modules/fineract/fineract.service';
import { borrowerLoanQuery } from '@modules/loan/borrower-loan.repository';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { overdueChargeSemantics } from './borrower-obligation-semantics';
import { quoteEarlySettlementFee } from './early-settlement.policy';
import { formatFineractDate } from './fineract-date';
import { LoanServicingService } from './loan-servicing.service';
import { OverdueServicingService } from './overdue-servicing.service';
import { normalizeOfficialRepaymentSchedule } from './repayment-schedule';
import { Loan } from './schemas/loan.schema';
@Injectable()
export class LoanPayoffService {
  constructor(
    private readonly servicing: LoanServicingService,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    private readonly fineract: FineractService,
    @Inject(OverdueServicingService)
    @Optional()
    private readonly overdueServicing: OverdueServicingService | undefined,
  ) {}

  async getPayoffQuote(
    loanId: string,
    borrowerId: string,
    transactionDate?: string,
  ) {
    await this.servicing.syncLoanServicing(loanId, { recalculateDebt: false });
    const loan = await borrowerLoanQuery(this.loans, loanId, borrowerId).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (loan.repaymentStatus === 'DEFAULTED' || loan.defaultedAt) {
      throw new AppException(
        ErrorCode.EARLY_SETTLEMENT_NOT_ALLOWED_FOR_DEFAULTED_LOAN,
      );
    }
    if (!['ACTIVE', 'OVERDUE'].includes(loan.status)) {
      throw new AppException(ErrorCode.PAYOFF_NOT_AVAILABLE);
    }
    if (!loan.fineractLoanId) {
      throw new AppException(ErrorCode.LOAN_NOT_PROVISIONED);
    }

    const now = new Date();
    const effectiveDate = transactionDate ?? formatFineractDate(now);
    let coreLoan: any;
    let template: any;
    let overdueEvidence:
      | {
          overduePrincipalInterest: number;
          lateInterestOnUnpaidInterest: number;
        }
      | undefined;
    try {
      coreLoan = await this.fineract.getLoan(loan.fineractLoanId);
      if (!coreLoan) throw new AppException(ErrorCode.LOAN_NOT_PROVISIONED);
      if (this.overdueServicing) {
        const overdue = await this.overdueServicing.project(
          loan,
          coreLoan,
          now,
        );
        overdueEvidence = overdue.installments
          ? {
              overduePrincipalInterest: overdue.installments.reduce(
                (sum, item) => sum + item.overduePrincipalInterest,
                0,
              ),
              lateInterestOnUnpaidInterest: overdue.installments.reduce(
                (sum, item) => sum + item.lateInterestOnUnpaidInterest,
                0,
              ),
            }
          : undefined;
        if (overdue.unpostedOverdueCharges > 0) {
          throw new AppException(ErrorCode.PAYOFF_NOT_AVAILABLE, {
            message:
              'Payoff is NOT READY: overdue obligation reconciliation is still pending in Fineract.',
          });
        }
      }
      template = await this.fineract.getLoanForeclosureTemplate(
        loan.fineractLoanId,
        { transactionDate: effectiveDate },
      );
    } catch (error) {
      if (error instanceof AppException) throw error;
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Không thể tính báo giá tất toán từ Core Banking',
      });
    }

    const money = (value: unknown): number => {
      const raw =
        value && typeof value === 'object' && 'amount' in value
          ? value.amount
          : value;
      const parsed = Number(raw ?? 0);
      if (!Number.isSafeInteger(parsed) || parsed < 0) {
        throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE);
      }
      return parsed;
    };
    const outstandingPrincipal = money(template?.principalPortion);
    const interestPortion = money(template?.interestPortion);
    const otherFees = money(template?.feeChargesPortion);
    const lateFees = money(template?.penaltyChargesPortion);
    const totalPayoffAmount = money(template?.amount);
    if (
      totalPayoffAmount <= 0 ||
      totalPayoffAmount !==
        outstandingPrincipal + interestPortion + otherFees + lateFees
    ) {
      throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE, {
        message: 'Báo giá tất toán từ Core Banking không hợp lệ',
      });
    }

    const schedule = normalizeOfficialRepaymentSchedule(loan, coreLoan);
    const cutoff = this.parsePayoffDate(effectiveDate);
    if (!cutoff) {
      throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE, {
        message: 'Payoff transaction date is invalid',
      });
    }
    cutoff.setUTCHours(23, 59, 59, 999);
    const overdueInterestFromSchedule = (schedule.installments as any[])
      .filter((period) => period.dueDate && new Date(period.dueDate) <= cutoff)
      .reduce(
        (total, period) =>
          total + Math.max(0, period.interestDue - period.interestPaid),
        0,
      );
    if (overdueInterestFromSchedule > interestPortion) {
      throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE, {
        message:
          'Fineract foreclosure interest is less than unpaid interest due at the payoff cutoff',
      });
    }
    const overdueInterest = overdueInterestFromSchedule;
    const providerDate = (value: unknown): Date | null => {
      if (Array.isArray(value) && value.length >= 3)
        return new Date(
          Date.UTC(Number(value[0]), Number(value[1]) - 1, Number(value[2])),
        );
      if (value instanceof Date) return value;
      if (typeof value === 'string')
        return (
          this.parsePayoffDate(value.slice(0, 10)) ??
          this.parsePayoffDate(value)
        );
      return null;
    };
    const periods = coreLoan.repaymentSchedule?.periods ?? [];
    const fee = quoteEarlySettlementFee(
      outstandingPrincipal,
      providerDate(coreLoan.timeline?.actualDisbursementDate) ??
        loan.actualDisbursementDate,
      providerDate(
        coreLoan.timeline?.expectedMaturityDate ??
          coreLoan.timeline?.maturityDate,
      ) ?? providerDate(periods[periods.length - 1]?.dueDate),
      cutoff,
      loan.earlySettlementPolicySnapshot,
    );
    if (!Number.isSafeInteger(totalPayoffAmount + fee.earlySettlementFee))
      throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE);
    return {
      ...fee,
      ...overdueChargeSemantics(lateFees, overdueEvidence),
      normalInterest: interestPortion,
      unpaidDueInterest: overdueInterest,
      borrowerId,
      cutoffAt: cutoff.toISOString(),
      dueUnpaidInterest: overdueInterest,
      accruedNotDueInterest: interestPortion - overdueInterest,
      totalInterest: interestPortion,
      penaltyFee: lateFees,
      credits: 0,
      providerPayoffAmount: totalPayoffAmount,
      totalPayoff: totalPayoffAmount + fee.earlySettlementFee,
      status: 'READY' as const,
      source: {
        interest: 'FINERACT_FORECLOSURE',
        dueInterest: 'FINERACT_REPAYMENT_SCHEDULE',
        scheduleDueInterest: overdueInterestFromSchedule,
      },
      accruedInterest: interestPortion - overdueInterest,
      currency: loan.currency ?? 'VND',
      lateFees,
      loanId: loan.id,
      otherFees,
      outstandingPrincipal,
      overdueInterest,
      totalPayoffAmount: totalPayoffAmount + fee.earlySettlementFee,
      transactionDate: effectiveDate,
    };
  }

  private parsePayoffDate(value: string): Date | null {
    const isoMatch = /^\s*(\d{4})-(\d{2})-(\d{2})\s*$/.exec(value);
    if (isoMatch) {
      const parsed = new Date(
        Date.UTC(
          Number(isoMatch[1]),
          Number(isoMatch[2]) - 1,
          Number(isoMatch[3]),
        ),
      );
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }

    const match = /^\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\s*$/.exec(value);
    if (!match) return null;
    const month = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ].findIndex((item) => item.toLowerCase() === match[2].toLowerCase());
    if (month < 0) return null;
    const parsed = new Date(
      Date.UTC(Number(match[3]), month, Number(match[1])),
    );
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
}
