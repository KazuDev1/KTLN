import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decimalToSafeNumber } from '@common/utils/decimal.util';
import { FineractService } from '@modules/fineract/fineract.service';
import { borrowerLoanQuery } from '@modules/loan/borrower-loan.repository';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LoanServicingService } from './loan-servicing.service';
import { OverdueServicingService } from './overdue-servicing.service';
import { ReducingBalanceService } from './reducing-balance.service';
import {
  applyOverdueProjection,
  normalizeOfficialRepaymentSchedule,
} from './repayment-schedule';
import { Loan } from './schemas/loan.schema';
@Injectable()
export class LoanRepaymentScheduleService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    private readonly fineract: FineractService,
    @Inject(OverdueServicingService)
    @Optional()
    private readonly overdueServicing: OverdueServicingService | undefined,
    private readonly servicing: LoanServicingService,
    private readonly reducingBalance: ReducingBalanceService,
  ) {}

  async getOfficialRepaymentSchedule(loanId: string, borrowerId: string) {
    const loan = await borrowerLoanQuery(this.loans, loanId, borrowerId).exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }
    if (
      loan.status !== 'ACTIVE' &&
      loan.status !== 'OVERDUE' &&
      loan.status !== 'COMPLETED'
    ) {
      throw new AppException(ErrorCode.LOAN_NOT_ACTIVE, {
        message: 'Loan is not active. No official schedule available.',
      });
    }
    if (!loan.fineractLoanId) {
      throw new AppException(ErrorCode.LOAN_NOT_PROVISIONED);
    }

    try {
      const coreLoan = await this.fineract.getLoan(loan.fineractLoanId);
      if (!coreLoan?.repaymentSchedule?.periods?.length) {
        throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE);
      }
      const schedule = normalizeOfficialRepaymentSchedule(loan, coreLoan);
      if (!this.overdueServicing) return schedule;
      const overdue = await this.overdueServicing.project(loan, coreLoan);
      return applyOverdueProjection(schedule, overdue);
    } catch (e) {
      if (e instanceof AppException) throw e;
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Cannot fetch official schedule from core banking',
      });
    }
  }

  async getRepaymentAmountForInstallment(
    loanId: string,
    borrowerId: string,
    installmentNumber: number,
  ) {
    await this.servicing.syncLoanServicing(loanId, { recalculateDebt: false });
    const schedule = await this.getOfficialRepaymentSchedule(
      loanId,
      borrowerId,
    );
    const next = schedule.nextInstallment as any;
    if (!next) throw new AppException(ErrorCode.REPAYMENT_NOT_DUE);
    if (next.installmentNumber !== installmentNumber) {
      throw new AppException(ErrorCode.REPAYMENT_INSTALLMENT_INVALID);
    }
    if (
      !Number.isSafeInteger(next.remainingTotal) ||
      next.remainingTotal <= 0
    ) {
      throw new AppException(ErrorCode.REPAYMENT_NOT_DUE);
    }
    return { amount: next.remainingTotal, schedule, installment: next };
  }

  async scheduleForBorrower(borrowerId: string, loanId: string) {
    const loan = await this.loans.findOne({ borrowerId, id: loanId }).exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }
    return this.reducingBalance.calculate(
      decimalToSafeNumber(loan.amount),
      decimalToSafeNumber(loan.annualInterestRate),
      loan.termMonths,
      loan.approvedAt ?? loan.createdAt,
      loan.productAmortizationType === 'amortizationType.equal.principal',
    );
  }
}
