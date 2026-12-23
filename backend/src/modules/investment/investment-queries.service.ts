import { FinancialMovement } from '@modules/financial-movement/schemas/financial-movement.schema';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { User } from '@modules/users/schemas/user.schema';
import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, type PipelineStage } from 'mongoose';
import { Loan } from '../loan/schemas/loan.schema';
import type {
  InvestmentListQueryDto,
  InvestmentListResponse,
} from './dto/investment-list-query.dto';
import type { InvestmentStaffQueryDto } from './dto/investment-staff-query.dto';
import {
  centsToMoney,
  outstandingOwnershipCents,
} from './investment-ownership';
import {
  isSecondaryTransferPosition,
  PRIMARY_COMMITTED_FILTER,
} from './investment-source';
import { Investment } from './schemas/investment.schema';

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
@Injectable()
export class InvestmentQueriesService {
  constructor(
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @Optional()
    @InjectModel(FinancialMovement.name)
    private readonly movements: Model<FinancialMovement> | undefined,
  ) {}

  async listForStaff(query: InvestmentStaffQueryDto) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const match: Record<string, unknown> = {};
    if (query.status) match.status = query.status;
    if (query.loanId) match.loanId = query.loanId;
    if (query.investorId) match.investorId = query.investorId;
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
    if (query.search?.trim()) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      const [matchedUsers, matchedLoans] = await Promise.all([
        typeof this.users?.find === 'function'
          ? this.users
              .find({
                $or: [
                  { fullName: pattern },
                  { email: pattern },
                  { phoneNumber: pattern },
                  { id: pattern },
                ],
              })
              .select('id -_id')
              .limit(200)
              .lean<Array<{ id: string }>>()
              .exec()
          : Promise.resolve([] as Array<{ id: string }>),
        typeof this.loans?.find === 'function'
          ? this.loans
              .find({ $or: [{ referenceCode: pattern }, { id: pattern }] })
              .select('id -_id')
              .limit(200)
              .lean<Array<{ id: string }>>()
              .exec()
          : Promise.resolve([] as Array<{ id: string }>),
      ]);
      const matchedUserIds = matchedUsers.map((u) => u.id);
      const matchedLoanIds = matchedLoans.map((l) => l.id);
      match.$or = [
        ...(matchedUserIds.length
          ? [{ investorId: { $in: matchedUserIds } }]
          : []),
        ...(matchedLoanIds.length ? [{ loanId: { $in: matchedLoanIds } }] : []),
        { investorId: pattern },
        { loanId: pattern },
        { blockchainTxId: pattern },
      ];
    }

    const buildEnrichStages = (
      matchStage: Record<string, unknown>,
    ): PipelineStage[] => [
      { $match: matchStage },
      {
        $lookup: {
          from: 'users',
          localField: 'investorId',
          foreignField: 'id',
          as: 'investor',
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
          investor: { $arrayElemAt: ['$investor', 0] },
          loan: { $arrayElemAt: ['$loan', 0] },
        },
      },
      {
        $project: {
          _id: 0,
          id: 1,
          investorId: 1,
          investorName: '$investor.fullName',
          investorEmail: '$investor.email',
          loanId: 1,
          referenceCode: '$loan.referenceCode',
          loanStatus: '$loan.status',
          fundingPercentage: {
            $convert: {
              input: {
                $cond: [
                  {
                    $and: [
                      { $gt: ['$loan.amount', 0] },
                      {
                        $ne: [{ $ifNull: ['$loan.fundedAmount', null] }, null],
                      },
                    ],
                  },
                  {
                    $multiply: [
                      { $divide: ['$loan.fundedAmount', '$loan.amount'] },
                      100,
                    ],
                  },
                  null,
                ],
              },
              to: 'double',
              onError: null,
              onNull: null,
            },
          },
          canRefund: {
            $and: [
              { $eq: ['$loan.status', 'STOPPED'] },
              {
                $or: [
                  { $in: ['$status', ['CONFIRMED', 'ACTIVE', 'COMPLETED']] },
                  {
                    $and: [
                      { $eq: ['$status', 'CANCELLED'] },
                      {
                        $in: [
                          '$refundState',
                          ['PENDING', 'RECONCILIATION_REQUIRED'],
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
          canRetryFunding: {
            $and: [
              { $in: ['$fundingState', ['PENDING', 'FAILED']] },
              { $ne: [{ $ifNull: ['$fundingIdempotencyKey', null] }, null] },
              { $ne: [{ $ifNull: ['$sourceSavingsAccountId', null] }, null] },
              { $in: ['$loan.status', ['FUNDING', 'FUNDED']] },
            ],
          },
          loanAmount: {
            $convert: { input: '$loan.amount', to: 'double', onError: null },
          },
          loanFundedAmount: {
            $convert: {
              input: '$loan.fundedAmount',
              to: 'double',
              onError: null,
            },
          },
          amount: {
            $convert: { input: '$amount', to: 'double', onError: null },
          },
          status: 1,
          fundingState: { $ifNull: ['$fundingState', 'CONFIRMED'] },
          refundState: { $ifNull: ['$refundState', 'NONE'] },
          blockchainTxId: 1,
          createdAt: 1,
        },
      },
    ];

    if (query.groupBy === 'loan') {
      const [
        pageLoanRows,
        totalDocuments,
        statusBreakdown,
        committedTotal,
        distinctLoans,
      ] = await Promise.all([
        this.investments
          .aggregate<{ _id: string; latestCreatedAt: Date }>([
            { $match: match },
            {
              $group: {
                _id: '$loanId',
                latestCreatedAt: { $max: '$createdAt' },
              },
            },
            { $sort: { latestCreatedAt: -1, _id: 1 } },
            { $skip: (page - 1) * limit },
            { $limit: limit },
          ])
          .exec(),
        this.investments.countDocuments(match).exec(),
        this.investments
          .aggregate<{ _id: string; count: number }>([
            { $match: match },
            { $group: { _id: '$status', count: { $sum: 1 } } },
          ])
          .exec(),
        this.investments
          .aggregate<{ total: number }>([
            {
              $match: {
                ...match,
                ...PRIMARY_COMMITTED_FILTER,
              },
            },
            {
              $group: {
                _id: null,
                total: { $sum: { $toDouble: '$amount' } },
              },
            },
          ])
          .exec(),
        this.investments.distinct('loanId', match).exec(),
      ]);

      const pageLoanIds = pageLoanRows.map((row) => row._id);
      const pageItems = pageLoanIds.length
        ? await this.investments
            .aggregate([
              ...buildEnrichStages({ ...match, loanId: { $in: pageLoanIds } }),
              { $sort: { createdAt: -1 } },
            ])
            .exec()
        : [];

      const byLoan = new Map<string, typeof pageItems>();
      for (const item of pageItems) {
        const list = byLoan.get(item.loanId);
        if (list) list.push(item);
        else byLoan.set(item.loanId, [item]);
      }

      const groups = pageLoanIds.map((loanId) => {
        const groupItems = byLoan.get(loanId) ?? [];
        const first = groupItems[0];
        return {
          loanId,
          referenceCode: first?.referenceCode ?? null,
          loanStatus: first?.loanStatus ?? null,
          loanAmount: first?.loanAmount ?? null,
          loanFundedAmount: first?.loanFundedAmount ?? null,
          fundingPercentage: first?.fundingPercentage ?? null,
          investmentCount: groupItems.length,
          totalAmount: groupItems.reduce(
            (sum, item) => sum + (Number(item.amount) || 0),
            0,
          ),
          latestCreatedAt: first?.createdAt ?? null,
          items: groupItems,
        };
      });

      const total = totalDocuments ?? 0;
      const totalGroups = distinctLoans.length;
      return {
        items: pageItems,
        groups,
        total,
        totalGroups,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(totalGroups / limit)),
        summary: {
          committedAmount: committedTotal[0]?.total ?? 0,
          activeLoanCount: totalGroups,
          statusBreakdown: Object.fromEntries(
            statusBreakdown.map((row) => [row._id, row.count]),
          ),
        },
      };
    }

    const pipeline: PipelineStage[] = [
      ...buildEnrichStages(match),
      { $sort: { createdAt: -1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
    ];

    const [
      items,
      totalDocuments,
      statusBreakdown,
      committedTotal,
      distinctLoans,
    ] = await Promise.all([
      this.investments.aggregate(pipeline).exec(),
      this.investments.countDocuments(match).exec(),
      this.investments
        .aggregate<{ _id: string; count: number }>([
          { $match: match },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ])
        .exec(),
      this.investments
        .aggregate<{ total: number }>([
          {
            $match: {
              ...match,
              ...PRIMARY_COMMITTED_FILTER,
            },
          },
          {
            $group: {
              _id: null,
              total: { $sum: { $toDouble: '$amount' } },
            },
          },
        ])
        .exec(),
      this.investments.distinct('loanId', match).exec(),
    ]);

    const total = totalDocuments ?? 0;
    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      summary: {
        committedAmount: committedTotal[0]?.total ?? 0,
        activeLoanCount: distinctLoans.length,
        statusBreakdown: Object.fromEntries(
          statusBreakdown.map((row) => [row._id, row.count]),
        ),
      },
    };
  }

  async listMine(
    investorId: string,
    query?: InvestmentListQueryDto,
  ): Promise<any> {
    const hasPagination = Boolean(query && Object.keys(query).length > 0);
    const page = Math.max(1, Number(query?.page ?? 1));
    const limit = Math.min(50, Math.max(1, Number(query?.limit ?? 20)));
    const filter = {
      investorId,
      ...(query?.status ? { status: query.status } : {}),
    };
    const sortBy = query?.sortBy ?? 'createdAt';
    const sortOrder = query?.sortOrder === 'asc' ? 1 : -1;
    let investmentsQuery = this.investments
      .find(filter)
      .sort({ [sortBy]: sortOrder, id: 1 });
    if (hasPagination) {
      investmentsQuery = investmentsQuery.skip((page - 1) * limit).limit(limit);
    }
    const [investments, totalItems] = await Promise.all([
      investmentsQuery.exec(),
      hasPagination
        ? this.investments.countDocuments(filter).exec()
        : Promise.resolve(0),
    ]);
    const loans = await this.loans
      .find({ id: { $in: investments.map((item) => item.loanId) } })
      .select(
        'id referenceCode borrowerId contractFlowVersion signingStatus amount fundedAmount fundingStartedAt fundingExpiresAt fundingDurationDays cancellationReason refundBatchId outstandingPrincipal termMonths loanProductId annualInterestRate currency purpose status createdAt updatedAt acceptedInterestRatePerPeriod acceptedPlatformFee productInterestRateFrequencyType productAmortizationType productInterestType productRepaymentEvery productRepaymentFrequencyType expectedNumberOfRepayments actualDisbursementDate aiRiskScore aiRiskLevel aiProbabilityOfDefault aiRecommendation acceptedRepaymentPreview -_id',
      )
      .exec();
    const borrowerIds = [...new Set(loans.map((loan) => loan.borrowerId))];
    const borrowers = borrowerIds.length
      ? await this.users
          .find({ id: { $in: borrowerIds } })
          .select('id fullName')
          .lean()
          .exec()
      : [];
    const borrowerMap = new Map(
      borrowers.map((borrower) => [borrower.id, borrower.fullName]),
    );
    const byId = new Map<string, Record<string, any>>(
      loans.map((loan) => {
        const publicLoan = loan.toJSON() as Record<string, any>;
        delete publicLoan._id;
        delete publicLoan.borrowerId;
        return [
          loan.id,
          {
            ...publicLoan,
            id: loan.id,
            amount: this.money(loan.amount),
            fundedAmount: this.money(loan.fundedAmount),
            borrowerName: borrowerMap.get(loan.borrowerId) ?? null,
          },
        ];
      }),
    );
    const returns = investments.length
      ? await this.payments
          .find({
            investmentId: { $in: investments.map((item) => item.id) },
            status: 'COMPLETED',
            type: 'INVESTOR_RETURN',
            userId: investorId,
          })
          .sort({ createdAt: 1, id: 1 })
          .exec()
      : [];
    const returnsByInvestment = new Map<string, Payment[]>();
    for (const repayment of returns) {
      const list = returnsByInvestment.get(repayment.investmentId ?? '') ?? [];
      list.push(repayment);
      returnsByInvestment.set(repayment.investmentId ?? '', list);
    }
    const saleMovements =
      this.movements && investments.length
        ? await this.movements
            .find({
              investmentId: { $in: investments.map((item) => item.id) },
              toUserId: investorId,
              type: 'INVESTMENT_TRANSFER_PAYOUT',
              status: 'COMPLETED',
            })
            .exec()
        : [];

    const items = investments.map((investment) => {
      const loan = byId.get(investment.loanId) ?? null;
      const repaymentItems = returnsByInvestment.get(investment.id) ?? [];
      const investedPrincipal = this.money(investment.amount);
      const principalReturned = repaymentItems.reduce(
        (total, item) => total + this.money(item.principalAmount),
        0,
      );
      const interestReceived = repaymentItems.reduce(
        (total, item) => total + this.money(item.interestAmount),
        0,
      );
      const totalReceived = repaymentItems.reduce(
        (total, item) => total + this.money(item.amount),
        0,
      );
      const refundedAmount = this.money(investment.refundedAmount);
      const transferredPrincipal = this.money(investment.transferredPrincipal);
      const sales = saleMovements.filter(
        (movement) => movement.investmentId === investment.id,
      );
      const transferSaleProceeds = sales.reduce(
        (sum, movement) => sum + this.money(movement.amount),
        0,
      );
      const earlySettlementCompensation = repaymentItems.reduce(
        (sum, item) => sum + this.money(item.earlySettlementFeeAmount),
        0,
      );
      const outstandingCents = outstandingOwnershipCents(investment);
      const loanAmount = this.money(loan?.amount);
      const expectedInterestTotal = this.money(
        loan?.acceptedRepaymentPreview?.totalInterest,
      );
      const expectedInterest =
        loanAmount > 0
          ? Math.round((expectedInterestTotal * investedPrincipal) / loanAmount)
          : undefined;
      const disbursementDate = loan?.actualDisbursementDate ?? null;
      const maturityDate = disbursementDate
        ? this.addMonths(
            new Date(disbursementDate),
            Number(loan?.termMonths ?? 0),
          )
        : null;

      return {
        acceptedAt: investment.acceptedAt,
        amount: investment.amount.toString(),
        refundedAmount: this.money(investment.refundedAmount),
        transferredPrincipal,
        investmentSource: isSecondaryTransferPosition(investment)
          ? 'SECONDARY_TRANSFER'
          : 'PRIMARY_FUNDING',
        primaryFundingContributed: isSecondaryTransferPosition(investment)
          ? 0
          : investedPrincipal,
        secondaryAcquisitionCost: isSecondaryTransferPosition(investment)
          ? investedPrincipal
          : 0,
        principalReceived: principalReturned,
        refundReceived: refundedAmount,
        transferSaleProceeds,
        earlySettlementCompensation,
        totalCashReceived:
          totalReceived + refundedAmount + transferSaleProceeds,
        transferDate: investment.ownershipEffectiveAt ?? null,
        refundedAt: investment.refundedAt ?? null,
        refundMovementId: investment.refundMovementId ?? null,
        refundBatchId: investment.refundBatchId ?? null,
        refundReason: investment.refundReason ?? null,
        contractStatus: investment.contractStatus ?? null,
        createdAt: investment.createdAt,
        disbursementDate,
        expectedInterest,
        fundingAuthorizedAt: investment.fundingAuthorizedAt ?? null,
        fundingDate:
          investment.fundingAuthorizedAt ??
          investment.acceptedAt ??
          investment.createdAt,
        authorizationMethod: investment.authorizationMethod,
        interestReceived,
        investedPrincipal,
        id: investment.id,
        investorAcceptanceId: investment.investorAcceptanceId,
        loanId: investment.loanId,
        loanOfferHash: investment.loanOfferHash,
        loanOfferId: investment.loanOfferId,
        loanOfferVersion: investment.loanOfferVersion,
        loan,
        maturityDate,
        outstandingPrincipal:
          outstandingCents > 0n ? centsToMoney(outstandingCents) : 0,
        principalReturned,
        repayments: repaymentItems.map((item) => ({
          borrowerRepaymentId: item.borrowerRepaymentId,
          completedAt: item.completedAt,
          createdAt: item.createdAt,
          fineractRepaymentTransactionId: item.fineractRepaymentTransactionId,
          feeAmount: this.money(item.feeAmount),
          id: item.id,
          interestAmount: this.money(item.interestAmount),
          earlySettlementFeeAmount: this.money(item.earlySettlementFeeAmount),
          penaltyAmount: this.money(item.penaltyAmount),
          principalAmount: this.money(item.principalAmount),
          status: item.status,
          totalAmount: this.money(item.amount),
        })),
        referenceCode: investment.referenceCode,
        signatureMethod: investment.signatureMethod ?? null,
        signedAt: investment.signedAt,
        status: investment.status,
        fundingState: investment.fundingState ?? 'CONFIRMED',
        refundState: investment.refundState ?? 'NONE',
        totalReceived: totalReceived + refundedAmount,
        updatedAt: investment.updatedAt,
      };
    });
    if (!hasPagination) return items;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const response: InvestmentListResponse = {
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

  async summary(investorId: string) {
    const positions = await this.investments
      .find({ investorId })
      .select(
        'id status fundingState amount transferOriginId principalReturned refundedAmount transferredPrincipal -_id',
      )
      .lean()
      .exec();
    const investmentId = { $in: positions.map((position) => position.id) };
    const sum = (field: string) => ({ $sum: { $ifNull: ['$' + field, 0] } });
    const [returns, proceeds] = positions.length
      ? await Promise.all([
          this.payments
            .aggregate([
              {
                $match: {
                  investmentId,
                  userId: investorId,
                  status: 'COMPLETED',
                  type: 'INVESTOR_RETURN',
                },
              },
              {
                $group: {
                  _id: null,
                  principal: sum('principalAmount'),
                  interest: sum('interestAmount'),
                  paid: sum('amount'),
                  compensation: sum('earlySettlementFeeAmount'),
                },
              },
            ])
            .exec(),
          this.movements
            ? this.movements
                .aggregate([
                  {
                    $match: {
                      investmentId,
                      toUserId: investorId,
                      status: 'COMPLETED',
                      type: 'INVESTMENT_TRANSFER_PAYOUT',
                    },
                  },
                  { $group: { _id: null, sales: sum('amount') } },
                ])
                .exec()
            : Promise.resolve([]),
        ])
      : [[], []];
    const principal = this.money(returns[0]?.principal);
    const interest = this.money(returns[0]?.interest);
    const paid = this.money(returns[0]?.paid);
    const sales = this.money(proceeds[0]?.sales);
    const totals = {
      activeInvestments: 0,
      activePrincipal: 0,
      completedInvestments: 0,
      totalInvested: 0,
      primaryFundingContributed: 0,
      secondaryAcquisitionCost: 0,
      refundReceived: 0,
    };
    for (const position of positions) {
      const amount = this.money(position.amount);
      if (position.status === 'ACTIVE' || position.status === 'CONFIRMED') {
        totals.activeInvestments++;
        const cents = outstandingOwnershipCents(position);
        if (cents > 0n) totals.activePrincipal += centsToMoney(cents);
      }
      if (position.status === 'COMPLETED' || position.status === 'TRANSFERRED')
        totals.completedInvestments++;
      if (position.status !== 'CANCELLED' && position.fundingState !== 'FAILED')
        totals.totalInvested += amount;
      if (isSecondaryTransferPosition(position))
        totals.secondaryAcquisitionCost += amount;
      else totals.primaryFundingContributed += amount;
      totals.refundReceived += this.money(position.refundedAmount);
    }
    return {
      ...totals,
      interestEarned: interest,
      interestReceived: interest,
      principalReturned: principal,
      principalReceived: principal,
      totalReceived: paid + totals.refundReceived,
      transferSaleProceeds: sales,
      earlySettlementCompensation: this.money(returns[0]?.compensation),
      totalCashReceived: paid + totals.refundReceived + sales,
    };
  }

  private money(value: unknown): number {
    if (value === null || value === undefined) return 0;
    const amount = Number(
      (value as { toString?: () => string })?.toString?.() ?? value,
    );
    return Number.isSafeInteger(amount) && amount >= 0 ? amount : 0;
  }

  private addMonths(date: Date, months: number): string | null {
    if (!Number.isSafeInteger(months) || months <= 0) return null;
    const result = new Date(date);
    result.setMonth(result.getMonth() + months);
    return result.toISOString();
  }
}
