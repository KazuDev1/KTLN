import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  decimalToScaledInteger,
  scaledIntegerToDecimal,
  toDecimal128,
} from '@common/utils/decimal.util';
import { Investment } from './schemas/investment.schema';
import { Loan } from '../loan/schemas/loan.schema';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { CreateInvestmentDto } from './dto/create-investment.dto';

@Injectable()
export class InvestmentService {
  constructor(
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    private readonly transactions: TransactionManagerService,
  ) {}

  async listMine(investorId: string) {
    const investments = await this.investments
      .find({ investorId })
      .sort({ createdAt: -1 })
      .exec();
    const loans = await this.loans
      .find({ id: { $in: investments.map((item) => item.loanId) } })
      .exec();
    const byId = new Map(loans.map((loan) => [loan.id, loan.toJSON()]));
    return investments.map((investment) => ({
      ...investment.toJSON(),
      loan: byId.get(investment.loanId) ?? null,
    }));
  }

  async create(investorId: string, input: CreateInvestmentDto) {
    return this.transactions.runInTransaction(async (session) => {
      const loan = await this.loans
        .findOne({ id: input.loanId })
        .session(session)
        .exec();
      if (!loan) {
        throw new NotFoundException({
          error: 'LOAN_NOT_FOUND',
          message: 'Loan was not found',
        });
      }
      if (!['APPROVED', 'FUNDING'].includes(loan.status)) {
        throw new BadRequestException({
          error: 'LOAN_NOT_OPEN_FOR_FUNDING',
          message: 'Loan is not open for funding',
        });
      }
      const amount = toDecimal128(input.amount);
      const fundedMinor = decimalToScaledInteger(loan.fundedAmount);
      const amountMinor = decimalToScaledInteger(amount);
      const principalMinor = decimalToScaledInteger(loan.amount);
      if (fundedMinor + amountMinor > principalMinor) {
        throw new BadRequestException({
          error: 'INVESTMENT_EXCEEDS_AVAILABLE_AMOUNT',
          message: 'Investment exceeds the remaining loan amount',
        });
      }
      const newFundedMinor = fundedMinor + amountMinor;
      const updatedLoan = await this.loans.findOneAndUpdate(
        {
          fundedAmount: loan.fundedAmount,
          id: loan.id,
          status: { $in: ['APPROVED', 'FUNDING'] },
        },
        {
          $set: {
            fundedAmount: scaledIntegerToDecimal(newFundedMinor),
            status: newFundedMinor === principalMinor ? 'FUNDED' : 'FUNDING',
          },
        },
        { returnDocument: 'after', session },
      );
      if (!updatedLoan) {
        throw new BadRequestException({
          error: 'LOAN_FUNDING_CONFLICT',
          message: 'Loan funding changed; retry the investment',
        });
      }
      const investment = new this.investments({
        amount,
        investorId,
        loanId: loan.id,
        status: 'CONFIRMED',
      });
      await investment.save({ session });
      return investment;
    });
  }
}
