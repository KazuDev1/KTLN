import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, type PipelineStage } from 'mongoose';
import { toDecimal128 } from '@common/utils/decimal.util';
import { Payment } from './schemas/payment.schema';
import { Loan } from '../loan/schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import { CreateRepaymentDto } from './dto/create-repayment.dto';
import type { PaymentStaffQueryDto } from './dto/payment-staff-query.dto';
import { LoanService } from '../loan/loan.service';
import { randomUUID } from 'crypto';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class PaymentService {
  constructor(
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly loanService: LoanService,
  ) {}

  listForUser(userId: string) {
    return this.payments.find({ userId }).sort({ createdAt: -1 }).exec();
  }

  /** Staff oversight list of payments with completed-volume summary. */
  async listForStaff(query: PaymentStaffQueryDto) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const match: Record<string, unknown> = {};
    if (query.status) match.status = query.status;
    if (query.type) match.type = query.type;
    if (query.loanId) match.loanId = query.loanId;
    if (query.fromDate || query.toDate) {
      const createdAt: Record<string, Date> = {};
      if (query.fromDate) createdAt.$gte = new Date(query.fromDate);
      if (query.toDate) {
        const to = new Date(query.toDate);
        to.setUTCHours(23, 59, 59, 999);
        createdAt.$lte = to;
      }
      match.createdAt = createdAt;
    }
    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      match.$or = [
        { userId: pattern },
        { loanId: pattern },
        { externalReference: pattern },
        { id: pattern },
      ];
    }

    const pipeline: PipelineStage[] = [
      { $match: match },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: 'id',
          as: 'payer',
        },
      },
      {
        $lookup: {
          from: 'loans',
          localField: 'loanId',
          foreignField: 'id',
          as: 'loan',
        },
      },
      {
        $set: {
          payer: { $arrayElemAt: ['$payer', 0] },
          loan: { $arrayElemAt: ['$loan', 0] },
        },
      },
      {
        $project: {
          _id: 0,
          id: 1,
          userId: 1,
          payerName: '$payer.fullName',
          payerEmail: '$payer.email',
          loanId: 1,
          loanStatus: '$loan.status',
          type: 1,
          status: 1,
          amount: {
            $convert: { input: '$amount', to: 'double', onError: null },
          },
          principalAmount: {
            $convert: {
              input: '$principalAmount',
              to: 'double',
              onError: null,
            },
          },
          interestAmount: {
            $convert: { input: '$interestAmount', to: 'double', onError: null },
          },
          penaltyAmount: {
            $convert: { input: '$penaltyAmount', to: 'double', onError: null },
          },
          externalReference: 1,
          blockchainTxId: 1,
          dueAt: 1,
          completedAt: 1,
          createdAt: 1,
        },
      },
      { $sort: { createdAt: -1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
    ];

    const [items, totalDocuments, statusBreakdown, completedAggregates] =
      await Promise.all([
        this.payments.aggregate(pipeline).exec(),
        this.payments.countDocuments(match).exec(),
        this.payments
          .aggregate<{ _id: string; count: number }>([
            { $match: match },
            { $group: { _id: '$status', count: { $sum: 1 } } },
          ])
          .exec(),
        this.payments
          .aggregate<{ count: number; total: number }>([
            { $match: { ...match, status: 'COMPLETED' } },
            {
              $group: {
                _id: null,
                count: { $sum: 1 },
                total: { $sum: { $toDouble: '$amount' } },
              },
            },
          ])
          .exec(),
      ]);

    const total = totalDocuments ?? 0;
    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      summary: {
        completedCount: completedAggregates[0]?.count ?? 0,
        completedAmount: completedAggregates[0]?.total ?? 0,
        statusBreakdown: Object.fromEntries(
          statusBreakdown.map((row) => [row._id, row.count]),
        ),
      },
    };
  }

  async requestRepayment(userId: string, input: CreateRepaymentDto) {
    const loan = await this.loans
      .findOne({ borrowerId: userId, id: input.loanId })
      .exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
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
