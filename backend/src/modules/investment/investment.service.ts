import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@infra/database/prisma.service';
import { CreateInvestmentDto } from './dto/create-investment.dto';

@Injectable()
export class InvestmentService {
  constructor(private readonly prisma: PrismaService) {}

  listMine(investorId: string) {
    return this.prisma.investment.findMany({
      include: { loan: true },
      orderBy: { createdAt: 'desc' },
      where: { investorId },
    });
  }

  async create(investorId: string, input: CreateInvestmentDto) {
    return this.prisma.$transaction(
      async (transaction) => {
        const loan = await transaction.loan.findUnique({
          where: { id: input.loanId },
        });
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
        const amount = new Prisma.Decimal(input.amount);
        if (loan.fundedAmount.add(amount).greaterThan(loan.amount)) {
          throw new BadRequestException({
            error: 'INVESTMENT_EXCEEDS_AVAILABLE_AMOUNT',
            message: 'Investment exceeds the remaining loan amount',
          });
        }
        const fundedAmount = loan.fundedAmount.add(amount);
        const investment = await transaction.investment.create({
          data: {
            amount,
            investorId,
            loanId: loan.id,
            status: 'CONFIRMED',
          },
        });
        await transaction.loan.update({
          data: {
            fundedAmount,
            status: fundedAmount.equals(loan.amount) ? 'FUNDED' : 'FUNDING',
          },
          where: { id: loan.id },
        });
        return investment;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}
