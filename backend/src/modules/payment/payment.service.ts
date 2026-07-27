import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@infra/database/prisma.service';
import { CreateRepaymentDto } from './dto/create-repayment.dto';

@Injectable()
export class PaymentService {
  constructor(private readonly prisma: PrismaService) {}

  listForUser(userId: string) {
    return this.prisma.payment.findMany({
      orderBy: { createdAt: 'desc' },
      where: { userId },
    });
  }

  async requestRepayment(userId: string, input: CreateRepaymentDto) {
    const loan = await this.prisma.loan.findFirst({
      where: { borrowerId: userId, id: input.loanId },
    });
    if (!loan) {
      throw new NotFoundException({
        error: 'LOAN_NOT_FOUND',
        message: 'Loan was not found',
      });
    }
    return this.prisma.payment.create({
      data: {
        amount: input.amount,
        loanId: loan.id,
        status: 'PENDING',
        type: 'REPAYMENT',
        userId,
      },
    });
  }
}
