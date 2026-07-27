import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { decimalToSafeNumber, toDecimal128 } from '@common/utils/decimal.util';
import { Loan } from '@infra/database/schemas/database.schemas';
import { CreateLoanDto } from './dto/create-loan.dto';
import { ReducingBalanceService } from './reducing-balance.service';

@Injectable()
export class LoanService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    private readonly reducingBalance: ReducingBalanceService,
  ) {}

  create(borrowerId: string, input: CreateLoanDto) {
    const amount = toDecimal128(input.amount);
    return this.loans.create({
      amount,
      annualInterestRate: toDecimal128(0, 4),
      borrowerId,
      outstandingPrincipal: amount,
      purpose: input.purpose.trim(),
      status: 'SUBMITTED',
      submittedAt: new Date(),
      termMonths: input.termMonths,
    });
  }

  listMine(borrowerId: string) {
    return this.loans.find({ borrowerId }).sort({ createdAt: -1 }).exec();
  }

  marketplace() {
    return this.loans
      .find({ status: { $in: ['APPROVED', 'FUNDING'] } })
      .select(
        'amount annualInterestRate fundedAmount id purpose status termMonths -_id',
      )
      .sort({ createdAt: -1 })
      .exec();
  }

  async scheduleForBorrower(borrowerId: string, loanId: string) {
    const loan = await this.loans.findOne({ borrowerId, id: loanId }).exec();
    if (!loan) {
      throw new NotFoundException({
        error: 'LOAN_NOT_FOUND',
        message: 'Loan was not found',
      });
    }
    return this.reducingBalance.calculate(
      decimalToSafeNumber(loan.amount),
      decimalToSafeNumber(loan.annualInterestRate),
      loan.termMonths,
      loan.approvedAt ?? loan.createdAt,
    );
  }
}
