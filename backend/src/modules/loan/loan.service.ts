import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@infra/database/prisma.service';
import { CreateLoanDto } from './dto/create-loan.dto';
import { ReducingBalanceService } from './reducing-balance.service';

@Injectable()
export class LoanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reducingBalance: ReducingBalanceService,
  ) {}

  create(borrowerId: string, input: CreateLoanDto) {
    return this.prisma.loan.create({
      data: {
        amount: input.amount,
        annualInterestRate: 0,
        borrowerId,
        outstandingPrincipal: input.amount,
        purpose: input.purpose.trim(),
        status: 'SUBMITTED',
        submittedAt: new Date(),
        termMonths: input.termMonths,
      },
    });
  }

  listMine(borrowerId: string) {
    return this.prisma.loan.findMany({
      orderBy: { createdAt: 'desc' },
      where: { borrowerId },
    });
  }

  marketplace() {
    return this.prisma.loan.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        amount: true,
        annualInterestRate: true,
        fundedAmount: true,
        id: true,
        purpose: true,
        status: true,
        termMonths: true,
      },
      where: { status: { in: ['APPROVED', 'FUNDING'] } },
    });
  }

  async scheduleForBorrower(borrowerId: string, loanId: string) {
    const loan = await this.prisma.loan.findFirst({
      where: { borrowerId, id: loanId },
    });
    if (!loan) {
      throw new NotFoundException({
        error: 'LOAN_NOT_FOUND',
        message: 'Loan was not found',
      });
    }
    return this.reducingBalance.calculate(
      loan.amount.toNumber(),
      loan.annualInterestRate.toNumber(),
      loan.termMonths,
      loan.approvedAt ?? loan.createdAt,
    );
  }
}
