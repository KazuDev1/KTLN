import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { toDecimal128 } from '@common/utils/decimal.util';
import { Payment } from './schemas/payment.schema';
import { Loan } from '../loan/schemas/loan.schema';
import { CreateRepaymentDto } from './dto/create-repayment.dto';
import { LoanService } from '../loan/loan.service';
import { randomUUID } from 'crypto';

@Injectable()
export class PaymentService {
  constructor(
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    private readonly loanService: LoanService,
  ) {}

  listForUser(userId: string) {
    return this.payments.find({ userId }).sort({ createdAt: -1 }).exec();
  }

  async requestRepayment(userId: string, input: CreateRepaymentDto) {
    const loan = await this.loans
      .findOne({ borrowerId: userId, id: input.loanId })
      .exec();
    if (!loan) {
      throw new NotFoundException({
        error: 'LOAN_NOT_FOUND',
        message: 'Loan was not found',
      });
    }

    const idempotencyKey = input.idempotencyKey || randomUUID();
    return this.loanService.repayFineractLoan(
      loan.id,
      userId,
      input.amount,
      idempotencyKey,
    );
  }
}
