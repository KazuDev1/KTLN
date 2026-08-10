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
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { FineractService } from '@modules/fineract/fineract.service';

@Injectable()
export class InvestmentService {
  constructor(
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly transactions: TransactionManagerService,
    private readonly fineract: FineractService,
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

  async create(investorId: string, loanId: string, input: CreateInvestmentDto) {
    // Basic verification without locking
    const initialLoan = await this.loans.findById(loanId).exec();
    if (!initialLoan) {
      throw new NotFoundException('Loan was not found');
    }

    if (initialLoan.borrowerId === investorId) {
      throw new BadRequestException('Borrower cannot invest in their own loan');
    }

    if (!['FUNDING'].includes(initialLoan.status)) {
      throw new BadRequestException(
        'Loan is not open for funding (must be FUNDING)',
      );
    }

    if (input.sourceSavingsAccountId) {
      const client = await this.fineract.findClient(investorId);
      if (!client) {
        throw new BadRequestException('Investor Fineract client not found');
      }

      const ownsAccount = await this.fineract.verifySavingsAccountOwnership(
        client.id.toString(),
        input.sourceSavingsAccountId,
      );
      if (!ownsAccount) {
        throw new BadRequestException(
          'Source savings account is invalid or not owned by investor',
        );
      }

      // Optional: Check available balance
      // Note: Phase 07 is logical reservation, not actual debit
    }

    return this.transactions.runInTransaction(async (session) => {
      // Lock loan document
      const loan = await this.loans
        .findOne({ _id: loanId })
        .session(session)
        .exec();

      if (!loan) {
        throw new NotFoundException('Loan was not found');
      }
      if (!['FUNDING'].includes(loan.status)) {
        throw new BadRequestException('Loan is not open for funding');
      }

      const amount = toDecimal128(input.amount);
      const fundedMinor = decimalToScaledInteger(
        loan.fundedAmount || toDecimal128(0),
      );
      const amountMinor = decimalToScaledInteger(amount);
      const principalMinor = decimalToScaledInteger(loan.amount);

      if (fundedMinor + amountMinor > principalMinor) {
        throw new BadRequestException(
          'Investment exceeds the remaining loan amount',
        );
      }

      const newFundedMinor = fundedMinor + amountMinor;
      const isFullyFunded = newFundedMinor === principalMinor;
      const newStatus = isFullyFunded ? 'FUNDED' : 'FUNDING';

      const updatedLoan = await this.loans.findOneAndUpdate(
        {
          _id: loan.id,
          fundedAmount: loan.fundedAmount, // optimistic lock check
          status: 'FUNDING',
        },
        {
          $set: {
            fundedAmount: scaledIntegerToDecimal(newFundedMinor),
            status: newStatus,
          },
        },
        { new: true, session },
      );

      if (!updatedLoan) {
        throw new BadRequestException(
          'Loan funding changed; retry the investment',
        );
      }

      const investment = new this.investments({
        amount,
        investorId,
        loanId: loan.id,
        status: 'CONFIRMED',
      });
      await investment.save({ session });

      await this.auditLogs.create(
        [
          {
            action: 'INVESTMENT_COMMITTED',
            actorUserId: investorId,
            result: 'SUCCESS',
            targetId: investment.id,
            targetType: 'INVESTMENT',
            metadata: {
              loanId: loan.id,
              amount: input.amount,
            },
          },
        ],
        { session },
      );

      await this.auditLogs.create(
        [
          {
            action: 'LOAN_FUNDING_UPDATED',
            actorUserId: investorId,
            result: 'SUCCESS',
            targetId: loan.id,
            targetType: 'LOAN',
            metadata: {
              fundedAmount: Number(updatedLoan.fundedAmount.toString()),
              investmentAmount: input.amount,
            },
          },
        ],
        { session },
      );

      if (isFullyFunded) {
        await this.auditLogs.create(
          [
            {
              action: 'LOAN_FULLY_FUNDED',
              actorUserId: investorId,
              result: 'SUCCESS',
              targetId: loan.id,
              targetType: 'LOAN',
            },
          ],
          { session },
        );
      }

      return investment;
    });
  }
}
