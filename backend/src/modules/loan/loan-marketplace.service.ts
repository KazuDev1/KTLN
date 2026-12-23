import { User } from '@modules/users/schemas/user.schema';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { QueryFilter } from 'mongoose';
import { Model } from 'mongoose';
import type { InvestorMarketplaceResponse } from './dto/investor-marketplace-query.dto';
import { InvestorMarketplaceQueryDto } from './dto/investor-marketplace-query.dto';
import { Loan } from './schemas/loan.schema';

@Injectable()
export class LoanMarketplaceService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  async marketplace(query?: InvestorMarketplaceQueryDto): Promise<any> {
    const hasPagination = Boolean(query && Object.keys(query).length > 0);
    const page = Math.max(1, Number(query?.page ?? 1));
    const limit = Math.min(50, Math.max(1, Number(query?.limit ?? 10)));
    const sortBy = query?.sortBy ?? 'createdAt';
    const sortOrder = query?.sortOrder === 'asc' ? 1 : -1;
    const marketplaceFilter = {
      status: 'FUNDING',
      fundingStartedAt: { $ne: null },
      $expr: { $gt: ['$amount', '$fundedAmount'] },
    } as QueryFilter<Loan>;
    let loansQuery = this.loans
      .find(marketplaceFilter)
      .select(
        'id contractFlowVersion signingStatus borrowerId amount fundedAmount fundingStartedAt fundingExpiresAt fundingDurationDays cancellationReason refundBatchId termMonths purpose loanProductId status aiRiskScore aiRiskLevel aiRecommendation aiProbabilityOfDefault expectedDisbursementDate createdAt acceptedInterestRatePerPeriod productInterestRateFrequencyType productAmortizationType annualInterestRate -_id',
      )
      .sort({ [sortBy]: sortOrder, id: 1 });
    if (hasPagination) {
      loansQuery = loansQuery.skip((page - 1) * limit).limit(limit);
    }
    const [loans, totalItems] = await Promise.all([
      loansQuery.lean().exec(),
      hasPagination
        ? this.loans.countDocuments(marketplaceFilter).exec()
        : Promise.resolve(0),
    ]);

    const borrowerIds = [
      ...new Set(loans.map((loan) => loan.borrowerId).filter(Boolean)),
    ];
    const borrowers =
      borrowerIds.length > 0
        ? await this.users
            .find({ id: { $in: borrowerIds } })
            .select('id fullName')
            .lean()
            .exec()
        : [];
    const borrowerMap = new Map(borrowers.map((b) => [b.id, b.fullName]));

    const items = loans
      .map((loan) => {
        // Marketplace consumers use the public UUID to invest. Do not leak
        // or accidentally substitute Mongo's internal _id in this API.
        const publicLoan = { ...loan } as Record<string, any>;
        delete publicLoan._id;
        delete publicLoan.borrowerId;
        const amount = Number(loan.amount.toString());
        const fundedAmount = Number(
          loan.fundedAmount ? loan.fundedAmount.toString() : 0,
        );
        return {
          ...publicLoan,
          id: loan.id,
          borrowerName: borrowerMap.get(loan.borrowerId) ?? null,
          amount,
          fundedAmount,
          remainingAmount: amount - fundedAmount,
          fundingProgress: amount > 0 ? fundedAmount / amount : 0,
          acceptedInterestRatePerPeriod: loan.acceptedInterestRatePerPeriod
            ? Number(loan.acceptedInterestRatePerPeriod.toString())
            : 0,
          annualInterestRate: loan.annualInterestRate
            ? Number(loan.annualInterestRate.toString())
            : 0,
          aiRiskScore: loan.aiRiskScore ?? null,
          aiRiskLevel: loan.aiRiskLevel ?? null,
          aiProbabilityOfDefault: loan.aiProbabilityOfDefault ?? null,
          aiRecommendation: loan.aiRecommendation ?? null,
        };
      })
      .filter((loan) => loan.remainingAmount > 0);

    if (!hasPagination) return items;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const response: InvestorMarketplaceResponse = {
      items,
      pagination: {
        page,
        limit,
        totalItems,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    };
    return response;
  }
}
