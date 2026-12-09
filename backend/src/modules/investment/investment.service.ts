import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, type PipelineStage } from 'mongoose';
import {
  decimalToScaledInteger,
  decimalToSafeNumber,
  scaledIntegerToDecimal,
  toDecimal128,
} from '@common/utils/decimal.util';
import { Investment } from './schemas/investment.schema';
import { Loan } from '../loan/schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { CreateInvestmentDto } from './dto/create-investment.dto';
import type { InvestmentStaffQueryDto } from './dto/investment-staff-query.dto';
import type { InvestmentListQueryDto, InvestmentListResponse } from './dto/investment-list-query.dto';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { FineractService } from '@modules/fineract/fineract.service';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { BankingService } from '@modules/banking/banking.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { LoanService } from '@modules/loan/loan.service';
import { ContractService } from '@modules/contract/contract.service';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { InvestorAcceptance } from './schemas/investor-acceptance.schema';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { SmartOtpCredential } from '@modules/auth/schemas/smart-otp-credential.schema';
import { createHash, randomUUID } from 'crypto';
import { generateCanonicalId } from '@common/utils/id-generator';
import { assertValidInvestmentAmount } from './investment.policy';
import { FundingLifecycleService } from '@modules/loan/funding-lifecycle.service';
import { centsToMoney, outstandingOwnershipCents } from './investment-ownership';
import { isSecondaryTransferPosition, PRIMARY_COMMITTED_FILTER } from './investment-source';
import { FinancialMovement } from '@modules/financial-movement/schemas/financial-movement.schema';
import { BlockchainService } from '@modules/blockchain/blockchain.service';

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const COMMITTED_INVESTMENT_STATUSES = [
  'CONFIRMED',
  'ACTIVE',
  'COMPLETED',
] as const;

const DIRECT_SINGLE_INVESTOR = 'DIRECT_SINGLE_INVESTOR' as const;

function directPayoutMovementKey(loanId: string): string {
  return `loan-direct-payout:${loanId}`;
}

export type InvestmentFundingInput = Pick<
  CreateInvestmentDto,
  'amount' | 'sourceSavingsAccountId' | 'idempotencyKey'
> &
  Partial<
    Pick<
      CreateInvestmentDto,
      | 'signatureData'
      | 'signatureMethod'
      | 'smartCaTransactionId'
      | 'smartOtp'
      | 'transactionPin'
    >
  > & {
  origin?: 'MANUAL' | 'AUTO_INVEST';
  autoInvestConfigId?: string;
  autoInvestExecutionId?: string;
  mandateId?: string;
  authorizationMethod?: 'SMART_OTP' | 'AUTO_INVEST_MANDATE';
};

@Injectable()
export class InvestmentService {
  private readonly logger = new Logger(InvestmentService.name);

  constructor(
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly transactions: TransactionManagerService,
    private readonly fineract: FineractService,
    @Optional()
    @InjectModel(Contract.name)
    private readonly contracts?: Model<Contract>,
    @Optional()
    @InjectModel(InvestorAcceptance.name)
    private readonly investorAcceptances?: Model<InvestorAcceptance>,
    @Optional()
    @Inject(BankingService)
    private readonly banking?: BankingService,
    @Optional()
    @Inject(FinancialMovementService)
    private readonly financialMovements?: FinancialMovementService,
    @Optional() @Inject(LoanService) private readonly loanService?: LoanService,
    @Optional()
    @Inject(ContractService)
    private readonly contractService?: ContractService,
    @Optional()
    @InjectModel(SmartOtpCredential.name)
    private readonly smartOtpCredentials?: Model<SmartOtpCredential>,
    @Optional() private readonly fundingLifecycle?: FundingLifecycleService,
    @Optional() @InjectModel(FinancialMovement.name) private readonly movements?: Model<FinancialMovement>,
    @Optional() private readonly blockchain?: BlockchainService,
  ) {}

  /** Staff oversight view across every investor subscription on the platform. */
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
                      { $ne: [{ $ifNull: ['$loan.fundedAmount', null] }, null] },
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
            { $group: { _id: '$loanId', latestCreatedAt: { $max: '$createdAt' } } },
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

  async listMine(investorId: string, query?: InvestmentListQueryDto): Promise<any> {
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
        'id referenceCode borrowerId amount fundedAmount fundingStartedAt fundingExpiresAt fundingDurationDays cancellationReason refundBatchId outstandingPrincipal termMonths loanProductId annualInterestRate currency purpose status createdAt updatedAt acceptedInterestRatePerPeriod acceptedPlatformFee productInterestRateFrequencyType productAmortizationType productInterestType productRepaymentEvery productRepaymentFrequencyType expectedNumberOfRepayments actualDisbursementDate aiRiskScore aiRiskLevel aiProbabilityOfDefault aiRecommendation acceptedRepaymentPreview -_id',
      )
      .exec();
    const borrowerIds = [...new Set(loans.map((loan) => loan.borrowerId))];
    const borrowers = borrowerIds.length
      ? await this.users.find({ id: { $in: borrowerIds } }).select('id fullName').lean().exec()
      : [];
    const borrowerMap = new Map(borrowers.map((borrower) => [borrower.id, borrower.fullName]));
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
    const saleMovements = this.movements && investments.length
      ? await this.movements.find({ investmentId: { $in: investments.map((item) => item.id) },
        toUserId: investorId, type: 'INVESTMENT_TRANSFER_PAYOUT', status: 'COMPLETED' }).exec() : [];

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
      const sales = saleMovements.filter((movement) => movement.investmentId === investment.id);
      const transferSaleProceeds = sales.reduce((sum, movement) => sum + this.money(movement.amount), 0);
      const earlySettlementCompensation = repaymentItems.reduce((sum, item) => sum + this.money(item.earlySettlementFeeAmount), 0);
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
        investmentSource: isSecondaryTransferPosition(investment) ? 'SECONDARY_TRANSFER' : 'PRIMARY_FUNDING',
        primaryFundingContributed: isSecondaryTransferPosition(investment) ? 0 : investedPrincipal,
        secondaryAcquisitionCost: isSecondaryTransferPosition(investment) ? investedPrincipal : 0,
        principalReceived: principalReturned,
        refundReceived: refundedAmount,
        transferSaleProceeds,
        earlySettlementCompensation,
        totalCashReceived: totalReceived + refundedAmount + transferSaleProceeds,
        transferDate: investment.ownershipEffectiveAt ?? null,
        refundedAt: investment.refundedAt ?? null,
        refundMovementId: investment.refundMovementId ?? null,
        refundBatchId: investment.refundBatchId ?? null,
        refundReason: investment.refundReason ?? null,
        contractStatus: investment.contractStatus ?? null,
        createdAt: investment.createdAt,
        disbursementDate,
        expectedInterest,
        fundingDate: investment.acceptedAt ?? investment.createdAt,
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
        outstandingPrincipal: outstandingCents > 0n ? centsToMoney(outstandingCents) : 0,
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
    const investments = await this.listMine(investorId);
    const activeStatuses = new Set(['CONFIRMED', 'ACTIVE']);
    const currentInvestments = investments.filter((item) =>
      activeStatuses.has(item.status),
    );
    return {
      activeInvestments: currentInvestments.length,
      activePrincipal: currentInvestments.reduce(
        (total, item) => total + item.outstandingPrincipal,
        0,
      ),
      completedInvestments: investments.filter(
        (item) => ['COMPLETED', 'TRANSFERRED'].includes(item.status),
      ).length,
      interestEarned: investments.reduce(
        (total, item) => total + item.interestReceived,
        0,
      ),
      principalReturned: investments.reduce(
        (total, item) => total + item.principalReturned,
        0,
      ),
      totalInvested: investments
        .filter(
          (item) =>
            item.status !== 'CANCELLED' && item.fundingState !== 'FAILED',
        )
        .reduce((total, item) => total + item.investedPrincipal, 0),
      totalReceived: investments.reduce(
        (total, item) => total + item.totalReceived,
        0,
      ),
      principalReceived: investments.reduce((sum, item) => sum + item.principalReceived, 0),
      interestReceived: investments.reduce((sum, item) => sum + item.interestReceived, 0),
      refundReceived: investments.reduce((sum, item) => sum + item.refundReceived, 0),
      transferSaleProceeds: investments.reduce((sum, item) => sum + item.transferSaleProceeds, 0),
      earlySettlementCompensation: investments.reduce((sum, item) => sum + item.earlySettlementCompensation, 0),
      totalCashReceived: investments.reduce((sum, item) => sum + item.totalCashReceived, 0),
      primaryFundingContributed: investments.reduce((sum, item) => sum + item.primaryFundingContributed, 0),
      secondaryAcquisitionCost: investments.reduce((sum, item) => sum + item.secondaryAcquisitionCost, 0),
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

  private async borrowerSavingsAccountId(loan: Loan): Promise<string | null> {
    if (loan.receivingAccountId) return String(loan.receivingAccountId);
    if (!this.banking) return null;
    return (await this.banking.getDefaultBankAccount(loan.borrowerId))?.id ?? null;
  }

  private async committedInvestmentCount(loanId: string, session?: any) {
    const model = this.investments as any;
    if (typeof model.countDocuments !== 'function') return 0;
    const query = model.countDocuments({
      loanId,
      status: { $in: [...COMMITTED_INVESTMENT_STATUSES] },
    });
    if (session && typeof query.session === 'function') query.session(session);
    return Number(
      typeof query.exec === 'function' ? await query.exec() : await query,
    );
  }

  async create(
    investorId: string,
    loanId: string,
    input: InvestmentFundingInput,
    smartOtpVerificationReference?: string,
  ) {
    if (!this.financialMovements || !this.banking) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
    }
    assertValidInvestmentAmount(input.amount);

    // ── Security prerequisites guard ────────────────────────────
    // Backend is the authority: even if mobile is bypassed, this blocks.
    const investor = await this.users.findOne({ id: investorId }).select('+transactionPinHash ekycStatus').exec();
    if (!investor) throw new AppException(ErrorCode.USER_NOT_FOUND);
    if (investor.ekycStatus !== 'APPROVED') throw new AppException(ErrorCode.EKYC_NOT_APPROVED);
    if (!investor.transactionPinHash) {
      throw new AppException(ErrorCode.INVESTMENT_SECURITY_PREREQUISITES_MISSING, {
        message: 'Transaction PIN chưa được thiết lập',
      });
    }
    if (this.smartOtpCredentials) {
      const smartOtpCred = await this.smartOtpCredentials.findOne({ userId: investorId }).select('status').exec();
      if (!smartOtpCred || smartOtpCred.status !== 'ACTIVE') {
        throw new AppException(ErrorCode.INVESTMENT_SECURITY_PREREQUISITES_MISSING, {
          message: 'Smart OTP chưa được kích hoạt',
        });
      }
    }

    const initialLoan = await this.loans.findOne({ id: loanId }).exec();
    if (!initialLoan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }

    if (initialLoan.borrowerId === investorId) {
      throw new AppException(ErrorCode.INVESTOR_SELF_INVESTMENT);
    }

    if (!['FUNDING'].includes(initialLoan.status)) {
      throw new AppException(ErrorCode.INVESTMENT_NOT_OPEN, {
        message: 'Loan is not open for funding (must be FUNDING)',
      });
    }
    if (!initialLoan.fundingExpiresAt || initialLoan.fundingExpiresAt <= new Date()) {
      throw new AppException(ErrorCode.INVESTMENT_NOT_OPEN, {
        message: 'Loan funding deadline has passed or is not configured',
      });
    }

    // Bind the payment attempt to the exact borrower offer before any money
    // movement. The controller has already verified Smart OTP; this lookup
    // makes the resulting acceptance evidence refer to the offer actually
    // shown to the investor.
    let signedOffer: Contract | null = null;
    if (this.contracts && this.investorAcceptances) {
      const offer = await this.contracts
        .findOne({
          id: initialLoan.currentApplicationContractId,
          loanId: initialLoan.id,
          scope: 'APPLICATION',
          type: 'LOAN',
          status: 'ACTIVE',
        })
        .exec();
      if (
        !offer ||
        !offer.signedAt ||
        !offer.signedContractHash ||
        offer.signedContractHash !== offer.documentHash ||
        offer.signedContractVersion !== offer.version
      ) {
        throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
      }
      signedOffer = offer;
    }

    let sourceSavingsAccountId = input.sourceSavingsAccountId;
    if (!sourceSavingsAccountId) {
      sourceSavingsAccountId = (
        await this.banking.getDefaultBankAccount(investorId)
      )?.id;
    }
    if (!sourceSavingsAccountId) {
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    }

    const client = await this.fineract.findClient(investorId);
    if (!client) throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);
    let sourceAccount = await this.fineract.getSavingsAccount(
      sourceSavingsAccountId,
    );
    if (!sourceAccount && this.fineract.isDevelopmentProvider?.()) {
      const repaired =
        await this.banking.ensureDefaultSavingsAccountForUser(investorId);
      sourceSavingsAccountId = repaired.id;
      sourceAccount = await this.fineract.getSavingsAccount(
        sourceSavingsAccountId,
      );
    }
    if (!sourceAccount) {
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    }
    const ownsAccount = await this.fineract.verifySavingsAccountOwnership(
      client.id.toString(),
      sourceSavingsAccountId,
    );
    if (!ownsAccount) {
      throw new AppException(ErrorCode.INVALID_PAYMENT_SOURCE, {
        message: 'Investor savings account is not owned by investor',
      });
    }
    const borrowerAccountId = await this.borrowerSavingsAccountId(initialLoan);
    // An omitted key is a new investment intent. Reusing a deterministic
    // investor/loan/amount key would incorrectly merge two intentional
    // participations by the same investor; clients that retry must send the
    // same explicit key.
    let idempotencyKey =
      input.idempotencyKey?.trim() || `investment-funding:${randomUUID()}`;
    let existing = await this.findByFundingIdempotencyKey(idempotencyKey);
    if (!existing && input.idempotencyKey?.trim()) {
      existing = await this.findRecoverableFunding(
        investorId,
        initialLoan.id,
        input.amount,
      );
      if (existing?.fundingIdempotencyKey) {
        idempotencyKey = existing.fundingIdempotencyKey;
      }
    }
    if (existing) {
      const isFundingPending = existing.fundingState === 'PENDING';
      const isFundingFailed = existing.fundingState === 'FAILED';
      const isRecoverable = isFundingPending || isFundingFailed;
      const sourceChanged =
        existing.sourceSavingsAccountId != null &&
        existing.sourceSavingsAccountId !== sourceSavingsAccountId;
      if (
        existing.investorId !== investorId ||
        existing.loanId !== initialLoan.id ||
        Number(existing.amount.toString()) !== input.amount ||
        (sourceChanged && !isRecoverable)
      ) {
        throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID, {
          message: 'Idempotency key is already bound to another investment',
        });
      }
      if (!isRecoverable) {
        return existing;
      }
      if (isFundingFailed) {
        await this.requeueFailedFunding(existing, sourceSavingsAccountId);
      }
      const directFunding = existing.fundingPath === DIRECT_SINGLE_INVESTOR;
      const fundingMovementKey = directFunding
        ? directPayoutMovementKey(initialLoan.id)
        : idempotencyKey;
      const fundingTargetAccountId = directFunding
        ? borrowerAccountId
        : this.fineract.getSettlementSavingsAccountId();
      if (!fundingTargetAccountId) {
        throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
      }
      await this.financialMovements.createPending({
        amount: Number(existing.amount.toString()),
        currency: initialLoan.currency ?? sourceAccount.currencyCode ?? 'VND',
        fromSavingsAccountId:
          existing.sourceSavingsAccountId ?? sourceSavingsAccountId,
        fromUserId: investorId,
        idempotencyKey: fundingMovementKey,
        investmentId: existing.id,
        loanId: initialLoan.id,
        toSavingsAccountId: fundingTargetAccountId,
        toUserId: directFunding ? initialLoan.borrowerId : null,
        type: directFunding ? 'BORROWER_DISBURSEMENT' : 'INVESTMENT_FUNDING',
      });
      try {
        const finalized = await this.completeFunding(
          investorId,
          idempotencyKey,
          Number(existing.amount.toString()),
          smartOtpVerificationReference,
        );
        await this.orchestrateIfFullyFunded(finalized);
        return finalized.investment;
      } catch (error: unknown) {
        if (
          error instanceof AppException &&
          error.code === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION
        ) {
          throw error;
        }
        await this.releaseFailedFunding(idempotencyKey, error);
        throw error;
      }
    }
    if (
      sourceAccount.active !== true &&
      sourceAccount.status?.toUpperCase() !== 'ACTIVE'
    ) {
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE);
    }
    if ((sourceAccount.availableBalance ?? 0) < input.amount) {
      throw new AppException(ErrorCode.INSUFFICIENT_FUNDS);
    }

    const signatureRequired = Boolean(
      input.authorizationMethod !== 'AUTO_INVEST_MANDATE' &&
        signedOffer &&
        this.investorAcceptances &&
        this.contractService,
    );
    const resolvedSignatureMethod =
      input.authorizationMethod === 'AUTO_INVEST_MANDATE'
        ? 'AUTO_INVEST_MANDATE'
        : input.signatureMethod ?? 'HANDWRITTEN';

    if (
      signatureRequired &&
      !['HANDWRITTEN', 'SMART_CA'].includes(resolvedSignatureMethod)
    ) {
      throw new AppException(ErrorCode.SIGNATURE_METHOD_INVALID);
    }
    if (
      signatureRequired &&
      resolvedSignatureMethod === 'HANDWRITTEN' &&
      !input.signatureData
    ) {
      throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
    }
    if (
      signatureRequired &&
      resolvedSignatureMethod === 'SMART_CA' &&
      !input.smartCaTransactionId
    ) {
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_FOUND);
    }

    let uploadedSignature: {
      signatureHash: string;
      signatureObjectKey: string;
    } | null = null;
    let smartCaSignatureEvidence: {
      transactionId: string;
      providerTransactionId?: string;
      signatureHash: string;
      signatureObjectKey?: string;
      signedAt?: Date;
    } | null = null;

    if (signatureRequired && resolvedSignatureMethod === 'SMART_CA') {
      const smartCaTx =
        await this.contractService!.validateInvestorSmartCaTransactionForInvestment(
          investorId,
          loanId,
          signedOffer!.id,
          input.smartCaTransactionId!,
        );
      smartCaSignatureEvidence = {
        transactionId: smartCaTx.id,
        providerTransactionId: smartCaTx.providerTransactionId ?? undefined,
        signatureHash:
          smartCaTx.signedDocumentHash ??
          createHash('sha256').update(smartCaTx.id).digest('hex'),
        signatureObjectKey: smartCaTx.signedDocumentObjectKey ?? undefined,
        signedAt: smartCaTx.signedAt ?? new Date(),
      };
    }

    try {
      await this.transactions.runInTransaction(async (session) => {
      const loan = await this.loans
        .findOne({ id: loanId })
        .session(session)
        .exec();

      if (!loan) {
        throw new AppException(ErrorCode.LOAN_NOT_FOUND);
      }
      if (!['FUNDING'].includes(loan.status)) {
        throw new AppException(ErrorCode.INVESTMENT_NOT_OPEN, {
          message: 'Loan is not open for funding (must be FUNDING)',
        });
      }
      const reserveAt = new Date();
      if (!loan.fundingExpiresAt || loan.fundingExpiresAt <= reserveAt) {
        throw new AppException(ErrorCode.INVESTMENT_NOT_OPEN, {
          message: 'Loan funding deadline has passed',
        });
      }

      const amount = toDecimal128(input.amount);
      const fundedMinor = decimalToScaledInteger(
        loan.fundedAmount || toDecimal128(0),
      );
      const reservedMinor = decimalToScaledInteger(
        loan.reservedFundingAmount || toDecimal128(0),
      );
      const amountMinor = decimalToScaledInteger(amount);
      const principalMinor = decimalToScaledInteger(loan.amount);
      const previousCommittedCount = await this.committedInvestmentCount(
        loan.id,
        session,
      );

      if (fundedMinor + reservedMinor + amountMinor > principalMinor) {
        throw new AppException(ErrorCode.INVESTMENT_LIMIT_EXCEEDED, {
          message: 'Investment exceeds the remaining loan amount',
        });
      }

      const concurrent = await this.investments
        .findOne({ fundingIdempotencyKey: idempotencyKey })
        .session(session)
        .exec();
      if (concurrent) {
        return {
          investment: concurrent,
          movementId: concurrent.fundingMovementId,
        };
      }

      const updatedLoan = await this.loans.findOneAndUpdate(
        this.buildFundingConcurrencyFilter(loan, reserveAt),
        {
          $set: {
            reservedFundingAmount: scaledIntegerToDecimal(
              reservedMinor + amountMinor,
            ),
          },
        },
        { returnDocument: 'after', session },
      );

      if (!updatedLoan) {
        throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID, {
          message: 'Loan funding changed; retry the investment',
        });
      }

      const investment = new this.investments({
        amount,
        authorizationMethod: input.authorizationMethod ?? 'SMART_OTP',
        autoInvestConfigId: input.autoInvestConfigId ?? null,
        autoInvestExecutionId: input.autoInvestExecutionId ?? null,
        borrowerId: loan.borrowerId,
        contractStatus: 'ACTIVE',
        fundingIdempotencyKey: idempotencyKey,
        fundingPath:
          loan.platformFeePolicyVersion == null &&
          fundedMinor === 0n &&
          previousCommittedCount === 0 &&
          amountMinor === principalMinor &&
          Boolean(borrowerAccountId)
            ? DIRECT_SINGLE_INVESTOR
            : 'CUSTODY',
        id: generateCanonicalId('inv'),
        investorId,
        loanId: loan.id,
        mandateId: input.mandateId ?? null,
        origin: input.origin ?? 'MANUAL',
        sourceSavingsAccountId,
        signatureMethod: resolvedSignatureMethod,
        signedAt: null,
        status: 'CONFIRMED',
        fundingState: 'PENDING',
        refundState: 'NONE',
      });
      await investment.save({ session });

      if (signatureRequired && resolvedSignatureMethod === 'HANDWRITTEN') {
        uploadedSignature = await this.contractService!.storeInvestorSignature(
          loan.id,
          investment.id,
          input.signatureData,
        );
      }

      // The investor confirms this exact offer before money movement. The
      // acceptance is unique per investment and binds the handwritten
      // or SmartCA signature artifact to the Smart OTP transaction evidence.
      if (signedOffer && this.investorAcceptances) {
        const acceptance = await this.ensureInvestorAcceptance(
          investment,
          loan,
          signedOffer,
          session,
          smartOtpVerificationReference,
          uploadedSignature,
          smartCaSignatureEvidence,
        );
        investment.investorAcceptanceId = acceptance.id;
        investment.acceptedAt = acceptance.acceptedAt;
        investment.loanOfferId = acceptance.loanOfferId;
        investment.loanOfferVersion = acceptance.loanOfferVersion;
        investment.loanOfferHash = acceptance.loanOfferHash;
        await investment.save({ session });
      }

      const movement = await this.financialMovements!.createPending(
        {
          amount: input.amount,
          currency: loan.currency ?? sourceAccount.currencyCode ?? 'VND',
          fromSavingsAccountId: sourceSavingsAccountId,
          fromUserId: investorId,
          idempotencyKey:
            investment.fundingPath === DIRECT_SINGLE_INVESTOR
              ? directPayoutMovementKey(loan.id)
              : idempotencyKey,
          investmentId: investment.id,
          loanId: loan.id,
          toSavingsAccountId:
            investment.fundingPath === DIRECT_SINGLE_INVESTOR
              ? borrowerAccountId!
              : this.fineract.getSettlementSavingsAccountId(),
          toUserId:
            investment.fundingPath === DIRECT_SINGLE_INVESTOR
              ? loan.borrowerId
              : null,
          type:
            investment.fundingPath === DIRECT_SINGLE_INVESTOR
              ? 'BORROWER_DISBURSEMENT'
              : 'INVESTMENT_FUNDING',
        },
        session,
      );
      investment.fundingMovementId = movement.id;
      await investment.save({ session });

      await this.auditLogs.create(
        [
          {
            action: 'INVESTMENT_FUNDING_RESERVED',
            actorUserId: investorId,
            result: 'SUCCESS',
            targetId: investment.id,
            targetType: 'INVESTMENT',
            metadata: {
              loanId: loan.id,
              amount: input.amount,
              idempotencyKey,
            },
          },
        ],
        { session, ordered: true },
      );

      return { investment, movementId: movement.id };
      });
    } catch (error) {
      const signatureToCleanup = uploadedSignature as {
        signatureObjectKey: string;
      } | null;
      if (signatureToCleanup) {
        await this.contractService?.deleteStoredSignature(
          signatureToCleanup.signatureObjectKey,
        );
      }
      throw error;
    }

    try {
      const finalized = await this.completeFunding(
        investorId,
        idempotencyKey,
        input.amount,
        smartOtpVerificationReference,
      );
      await this.orchestrateIfFullyFunded(finalized);
      return finalized.investment;
    } catch (error: unknown) {
      if (
        error instanceof AppException &&
        error.code === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION
      ) {
        throw error;
      }
      try {
        await this.releaseFailedFunding(idempotencyKey, error);
      } catch {
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
      throw error;
    }
  }

  async refund(investmentId: string, actorUserId: string) {
    if (this.fundingLifecycle) {
      return this.fundingLifecycle.refundInvestment(investmentId, actorUserId);
    }
    if (!this.financialMovements || !this.banking) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
    }
    const investment = await this.investments
      .findOne({ id: investmentId })
      .exec();
    if (!investment) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
    const loan = await this.loans.findOne({ id: investment.loanId }).exec();
    if (!loan || loan.status !== 'STOPPED') {
      throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID, {
        message:
          'Investment can only be refunded after loan cancellation or rejection',
      });
    }
    if (
      investment.status === 'CANCELLED' &&
      investment.refundState === 'REFUNDED'
    ) {
      return investment;
    }
    const canRefundPosition =
      ['CONFIRMED', 'ACTIVE', 'COMPLETED'].includes(investment.status) ||
      (investment.status === 'CANCELLED' &&
        ['PENDING', 'RECONCILIATION_REQUIRED'].includes(
          investment.refundState ?? 'NONE',
        ));
    if (!canRefundPosition) {
      throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID);
    }

    const target =
      (investment.sourceSavingsAccountId &&
        (await this.fineract.getSavingsAccount(
          investment.sourceSavingsAccountId,
        ))) ??
      (await this.banking.getDefaultBankAccount(investment.investorId));
    if (!target) throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    const movementKey = `investment-refund:${investment.id}`;
    const movement = await this.financialMovements.createPending({
      amount: decimalToSafeNumber(investment.amount),
      currency: loan.currency ?? 'VND',
      fromSavingsAccountId: this.fineract.getSettlementSavingsAccountId(),
      fromUserId: null,
      idempotencyKey: movementKey,
      investmentId: investment.id,
      loanId: loan.id,
      toSavingsAccountId: target.id,
      toUserId: investment.investorId,
      type: 'INVESTMENT_REFUND',
    });
    await this.financialMovements.execute(movementKey);

    return this.transactions.runInTransaction(async (session) => {
      const current = await this.investments
        .findOne({ id: investment.id })
        .session(session)
        .exec();
      if (!current) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
      if (current.status === 'CANCELLED' && current.refundState === 'REFUNDED') {
        return current;
      }
      current.refundMovementId = movement.id;
      current.status = 'CANCELLED';
      current.refundState = 'REFUNDED';
      await current.save({ session });
      const currentLoan = await this.loans
        .findOne({ id: loan.id })
        .session(session)
        .exec();
      if (currentLoan) {
        const funded = decimalToScaledInteger(currentLoan.fundedAmount);
        const amount = decimalToScaledInteger(current.amount);
        currentLoan.fundedAmount = scaledIntegerToDecimal(
          funded > amount ? funded - amount : 0n,
        );
        await currentLoan.save({ session });
      }
      await this.auditLogs.create(
        [
          {
            action: 'INVESTMENT_REFUNDED',
            actorUserId,
            result: 'SUCCESS',
            targetId: current.id,
            targetType: 'INVESTMENT',
            metadata: { movementKey, loanId: loan.id },
          },
        ],
        { session, ordered: true },
      );
      return current;
    });
  }

  async retryFunding(investmentId: string, actorUserId: string) {
    if (!this.financialMovements) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
    }
    const investment = await this.investments
      .findOne({ id: investmentId })
      .exec();
    if (!investment) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
    const isFundingPending =
      investment.status === 'CONFIRMED' &&
      investment.fundingState === 'PENDING';
    const isFundingFailed =
      investment.status === 'CANCELLED' &&
      investment.fundingState === 'FAILED';
    const isAlreadyCommitted =
      (['CONFIRMED', 'ACTIVE', 'COMPLETED'].includes(investment.status) &&
        !isFundingPending) ||
      (investment.status === 'CANCELLED' &&
        investment.refundState != null &&
        investment.refundState !== 'NONE');
    if (isAlreadyCommitted) {
      return investment;
    }
    if (
      !(isFundingPending || isFundingFailed) ||
      !investment.fundingIdempotencyKey ||
      !investment.sourceSavingsAccountId
    ) {
      throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID);
    }
    const loan = await this.loans.findOne({ id: investment.loanId }).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (!['FUNDING', 'FUNDED'].includes(loan.status)) {
      throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID);
    }
    if (isFundingFailed) {
      await this.requeueFailedFunding(
        investment,
        investment.sourceSavingsAccountId,
      );
    }
    const directFunding = investment.fundingPath === DIRECT_SINGLE_INVESTOR;
    const borrowerAccountId = directFunding
      ? await this.borrowerSavingsAccountId(loan)
      : null;
    if (directFunding && !borrowerAccountId) {
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    }
    const fundingMovementKey = directFunding
      ? directPayoutMovementKey(loan.id)
      : investment.fundingIdempotencyKey;
    await this.financialMovements.createPending({
      amount: decimalToSafeNumber(investment.amount),
      currency: loan.currency ?? 'VND',
      fromSavingsAccountId: investment.sourceSavingsAccountId,
      fromUserId: investment.investorId,
      idempotencyKey: fundingMovementKey,
      investmentId: investment.id,
      loanId: loan.id,
      toSavingsAccountId: directFunding
        ? borrowerAccountId!
        : this.fineract.getSettlementSavingsAccountId(),
      toUserId: directFunding ? loan.borrowerId : null,
      type: directFunding ? 'BORROWER_DISBURSEMENT' : 'INVESTMENT_FUNDING',
    });
    try {
      const finalized = await this.completeFunding(
        investment.investorId,
        investment.fundingIdempotencyKey,
        decimalToSafeNumber(investment.amount),
      );
      await this.orchestrateIfFullyFunded(finalized);
      await this.auditLogs.create([
        {
          action: 'INVESTMENT_FUNDING_RETRIED',
          actorUserId,
          result: 'SUCCESS',
          targetId: investment.id,
          targetType: 'INVESTMENT',
        },
      ]);
      return finalized.investment;
    } catch (error: unknown) {
      if (
        error instanceof AppException &&
        error.code === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION
      ) {
        throw error;
      }
      await this.releaseFailedFunding(investment.fundingIdempotencyKey, error);
      throw error;
    }
  }

  private async findByFundingIdempotencyKey(key: string) {
    const model = this.investments as Model<Investment> & {
      findOne?: Model<Investment>['findOne'];
    };
    if (typeof model.findOne !== 'function') return null;
    return model.findOne({ fundingIdempotencyKey: key }).exec();
  }

  private async findRecoverableFunding(
    investorId: string,
    loanId: string,
    amount: number,
  ) {
    return this.investments
      .findOne({
        amount: toDecimal128(amount),
        investorId,
        loanId,
        fundingState: { $in: ['PENDING', 'FAILED'] },
      })
      .sort({ createdAt: -1 })
      .exec();
  }

  private async completeFunding(
    investorId: string,
    idempotencyKey: string,
    amount: number,
    smartOtpVerificationReference?: string,
  ) {
    const investment = await this.findByFundingIdempotencyKey(idempotencyKey);
    if (!investment) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
    if (investment.fundingPath !== DIRECT_SINGLE_INVESTOR) {
      const transfer = await this.financialMovements!.execute(idempotencyKey);
      if (!transfer.completed) {
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
    }
    try {
      const finalized = await this.finalizeFunding(
        investorId,
        idempotencyKey,
        amount,
        smartOtpVerificationReference,
      );
      await this.recordInvestmentBlockchainEvidence(finalized.investment, investorId);
      return finalized;
    } catch (error: unknown) {
      // The external transfer is already completed. Do not mark the
      // investment failed or release its reservation; reconciliation/retry
      // must finish the Mongo acceptance + investment commit idempotently.
      if (
        error instanceof AppException &&
        error.code === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION
      ) {
        throw error;
      }
      throw new AppException(
        ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        { cause: error },
      );
    }
  }

  private async recordInvestmentBlockchainEvidence(
    investment: Investment,
    investorId: string,
  ) {
    if (!this.blockchain || !['CONFIRMED', 'ACTIVE', 'COMPLETED'].includes(investment.status)) return;
    try {
      const loan = await this.loans
        .findOne({ id: investment.loanId })
        .select('id amount currency')
        .lean()
        .exec();
      if (!loan) return;
      const amount = Math.round(Number(investment.amount.toString()));
      const principal = Math.round(Number(loan.amount.toString()));
      if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(principal) || principal <= 0) return;
      const ownershipBps = Math.max(1, Math.min(10000, Math.round((amount / principal) * 10000)));
      const signatureHash = investment.investorAcceptanceId && this.investorAcceptances
        ? (await this.investorAcceptances.findOne({ id: investment.investorAcceptanceId }).select('signatureHash').lean().exec())?.signatureHash
        : null;
      const details: Record<string, string> = {
        investmentId: investment.id,
        loanId: loan.id,
        amount: String(amount),
        currency: String(loan.currency ?? 'VND'),
        ownershipBps: String(ownershipBps),
        signatureMethod: investment.signatureMethod === 'SMART_CA' ? 'SMART_CA' : 'HANDWRITTEN',
      };
      if (investment.loanOfferHash) details.contractHash = investment.loanOfferHash;
      if (signatureHash) details.signatureHash = signatureHash;
      const event = await this.blockchain.recordWorkflowEvent({
        aggregateType: 'LOAN',
        aggregateId: loan.id,
        eventType: 'INVESTMENT_COMMITTED',
        actorRole: 'INVESTOR',
        actorId: investorId,
        subjectId: loan.borrowerId,
        idempotencyKey: `investment-committed:${investment.id}`,
        occurredAt: investment.acceptedAt ?? investment.createdAt,
        details,
      });
      if (event.transactionId) {
        await this.investments.updateOne(
          { id: investment.id, blockchainTxId: { $in: [null, event.transactionId] } },
          { $set: { blockchainTxId: event.transactionId } },
        ).exec();
      }
    } catch {
      this.logger.warn('Blockchain investment event recording failed');
    }
  }

  async retryFundedOrchestration(loanId: string, actorUserId: string) {
    const loan = await this.loans
      .findOne({ id: loanId, status: 'FUNDED' })
      .exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    const investment = await this.investments
      .findOne({ loanId, status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED'] } })
      .sort({ createdAt: 1, id: 1 })
      .exec();
    if (!investment) throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    await this.orchestrateIfFullyFunded(
      { investment, loanId, loanStatus: 'FUNDED' },
      actorUserId,
    );
    const refreshedLoan = await this.loans.findOne({ id: loanId }).exec();
    if (!refreshedLoan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    return refreshedLoan;
  }

  private async orchestrateIfFullyFunded(
    finalized: {
    investment: Investment;
    loanId: string;
    loanStatus?: string;
    },
    actorUserId = 'SYSTEM',
  ) {
    if (finalized.loanStatus === 'FUNDED' && this.loanService) {
      const claimed = await this.loans
        .findOneAndUpdate(
          {
            id: finalized.loanId,
            status: 'FUNDED',
            $or: [
              { fundedOrchestrationStatus: null },
              { fundedOrchestrationStatus: 'PENDING' },
              { fundedOrchestrationStatus: 'FAILED' },
              { fundedOrchestrationStatus: 'RECONCILIATION_REQUIRED' },
              {
                fundedOrchestrationStatus: 'PROCESSING',
                fundedOrchestrationAttemptAt: {
                  $lt: new Date(Date.now() - 60_000),
                },
              },
            ],
          },
          {
            $set: {
              fundedOrchestrationAttemptAt: new Date(),
              fundedOrchestrationFailureCode: null,
              fundedOrchestrationStatus: 'PROCESSING',
              fundedOrchestrationStep: 'FINAL_AGREEMENT',
            },
            $inc: { fundedOrchestrationRetryCount: 1 },
          },
          { returnDocument: 'after' },
        )
        .exec();
      if (!claimed) return;
      try {
        const loan = await this.loans
          .findOne({ id: finalized.loanId })
          .select('borrowerId')
          .lean()
          .exec();
        if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
        if (!this.contractService) {
          throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
        }
        await this.contractService.createForLoan(
          loan.borrowerId,
          finalized.loanId,
        );
        await this.loans
          .updateOne(
            { id: finalized.loanId, status: 'FUNDED' },
            { $set: { fundedOrchestrationStep: 'DISBURSEMENT_POLICY' } },
          )
          .exec();
        const orchestrated = await this.loanService.orchestrateFundedLoan(
          finalized.loanId,
          actorUserId,
        );
        const disbursementFailed = [
          'FAILED',
          'RECONCILIATION_REQUIRED',
        ].includes(orchestrated.disbursementStatus ?? '');
        await this.loans
          .updateOne(
            { id: finalized.loanId },
            {
              $set: {
                fundedOrchestrationStatus:
                  orchestrated.status === 'ACTIVE'
                    ? 'COMPLETED'
                    : disbursementFailed
                      ? 'FAILED'
                      : 'PENDING',
                fundedOrchestrationStep:
                  orchestrated.status === 'ACTIVE'
                    ? 'ACTIVE'
                    : disbursementFailed
                      ? 'FAILED'
                      : ['PENDING', 'PROCESSING'].includes(
                          orchestrated.disbursementStatus ?? '',
                        )
                        ? 'DISBURSING'
                        : 'WAITING_FOR_GUARDS',
                fundedOrchestrationFailureCode: disbursementFailed
                  ? orchestrated.disbursementFailureCode ?? null
                  : null,
              },
            },
          )
          .exec();
      } catch (error: unknown) {
        const failureCode =
          error instanceof AppException
            ? error.code
            : ErrorCode.INTERNAL_SERVER_ERROR;
        this.logger.error(
          'Funded loan orchestration deferred for [redacted]: [redacted]',
        );
        await this.loans
          .updateOne(
            { id: finalized.loanId },
            {
              $set: {
                fundedOrchestrationFailureCode: failureCode,
                fundedOrchestrationStatus:
                  failureCode === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION ||
                  failureCode === ErrorCode.FINERACT_UNAVAILABLE
                    ? 'RECONCILIATION_REQUIRED'
                    : 'FAILED',
                fundedOrchestrationStep: 'FAILED',
              },
            },
          )
          .exec();
      }
    }
  }

  private async requeueFailedFunding(
    existing: Investment,
    sourceSavingsAccountId: string,
  ) {
    await this.transactions.runInTransaction(async (session) => {
      const investment = await this.investments
        .findOne({
          id: existing.id,
          status: 'CANCELLED',
          fundingState: 'FAILED',
        })
        .session(session)
        .exec();
      if (!investment) return null;
      const loan = await this.loans
        .findOne({ id: investment.loanId })
        .session(session)
        .exec();
      if (!loan || loan.status !== 'FUNDING' || !loan.fundingStartedAt) {
        throw new AppException(ErrorCode.INVESTMENT_NOT_OPEN);
      }
      const fundedMinor = decimalToScaledInteger(loan.fundedAmount);
      const reservedMinor = decimalToScaledInteger(
        loan.reservedFundingAmount || toDecimal128(0),
      );
      const amountMinor = decimalToScaledInteger(investment.amount);
      const principalMinor = decimalToScaledInteger(loan.amount);
      if (fundedMinor + reservedMinor + amountMinor > principalMinor) {
        throw new AppException(ErrorCode.INVESTMENT_LIMIT_EXCEEDED);
      }
      const updatedLoan = await this.loans.findOneAndUpdate(
        this.buildFundingConcurrencyFilter(loan, new Date()),
        {
          $set: {
            reservedFundingAmount: scaledIntegerToDecimal(
              reservedMinor + amountMinor,
            ),
          },
        },
        { returnDocument: 'after', session },
      );
      if (!updatedLoan) {
        throw new AppException(ErrorCode.INVESTMENT_LIMIT_EXCEEDED);
      }
      investment.sourceSavingsAccountId = sourceSavingsAccountId;
      investment.status = 'CONFIRMED';
      investment.fundingState = 'PENDING';
      await investment.save({ session });
    });
  }

  private async finalizeFunding(
    investorId: string,
    idempotencyKey: string,
    amountValue: number,
    smartOtpVerificationReference?: string,
  ) {
    return this.transactions.runInTransaction(async (session) => {
      const investment = await this.investments
        .findOne({ fundingIdempotencyKey: idempotencyKey })
        .session(session)
        .exec();
      if (!investment) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
      if (
        investment.status === 'CONFIRMED' &&
        investment.fundingState !== 'PENDING' &&
        investment.fundingState !== 'FAILED'
      ) {
        if (this.investorAcceptances) {
          const acceptance = await this.investorAcceptances
            .findOne({ investmentId: investment.id })
            .session(session)
            .exec();
          if (!acceptance) {
            throw new AppException(
              ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
            );
          }
        }
        const loan = await this.loans.findOne({ id: investment.loanId }).exec();
        return {
          investment,
          loanId: investment.loanId,
          loanStatus: loan?.status,
        };
      }
      const loan = await this.loans
        .findOne({ id: investment.loanId })
        .session(session)
        .exec();
      if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
      let acceptance: InvestorAcceptance | null = null;
      if (this.contracts && this.investorAcceptances) {
        const offer = await this.contracts
          .findOne({
            id: loan.currentApplicationContractId,
            loanId: loan.id,
            scope: 'APPLICATION',
            type: 'LOAN',
            status: 'ACTIVE',
          })
          .session(session)
          .exec();
        if (
          !offer ||
          !offer.signedAt ||
          !offer.signedContractHash ||
          offer.signedContractHash !== offer.documentHash ||
          offer.signedContractVersion !== offer.version
        ) {
          throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
        }
        acceptance = await this.ensureInvestorAcceptance(
          investment,
          loan,
          offer,
          session,
          smartOtpVerificationReference,
        );
      }
      const fundedMinor = decimalToScaledInteger(loan.fundedAmount);
      const reservedMinor = decimalToScaledInteger(
        loan.reservedFundingAmount || toDecimal128(0),
      );
      const amountMinor = decimalToScaledInteger(toDecimal128(amountValue));
      const principalMinor = decimalToScaledInteger(loan.amount);
      const newFundedMinor = fundedMinor + amountMinor;
      if (newFundedMinor > principalMinor || reservedMinor < amountMinor) {
        throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
      }
      const fullyFunded = newFundedMinor === principalMinor;
      const updatedLoan = await this.loans.findOneAndUpdate(
        this.buildFundingConcurrencyFilter(loan),
        {
          $set: {
            fundedAmount: scaledIntegerToDecimal(newFundedMinor),
            reservedFundingAmount: scaledIntegerToDecimal(
              reservedMinor - amountMinor,
            ),
            status: fullyFunded ? 'FUNDED' : 'FUNDING',
          },
        },
        { returnDocument: 'after', session },
      );
      if (!updatedLoan) {
        throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID, {
          message: 'Loan funding changed; retry the investment',
        });
      }
      investment.status = 'CONFIRMED';
      investment.fundingState = 'CONFIRMED';
      if (acceptance) {
        investment.investorAcceptanceId = acceptance.id;
        investment.acceptedAt = acceptance.acceptedAt;
        investment.signedAt = acceptance.acceptedAt;
        investment.loanOfferId = acceptance.loanOfferId;
        investment.loanOfferVersion = acceptance.loanOfferVersion;
        investment.loanOfferHash = acceptance.loanOfferHash;
      }
      await investment.save({ session });
      await this.auditLogs.create(
        [
          {
            action: 'INVESTMENT_COMMITTED',
            actorUserId: investorId,
            result: 'SUCCESS',
            targetId: investment.id,
            targetType: 'INVESTMENT',
            metadata: { amount: amountValue, idempotencyKey },
          },
          {
            action: 'LOAN_FUNDING_UPDATED',
            actorUserId: investorId,
            result: 'SUCCESS',
            targetId: loan.id,
            targetType: 'LOAN',
            metadata: {
              fundedAmount: Number(updatedLoan.fundedAmount.toString()),
              investmentAmount: amountValue,
            },
          },
        ],
        { session, ordered: true },
      );
      if (fullyFunded) {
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
          { session, ordered: true },
        );
      }
      return { investment, loanId: loan.id, loanStatus: updatedLoan.status };
    });
  }

  private async releaseFailedFunding(key: string, error: unknown) {
    await this.transactions.runInTransaction(async (session) => {
      const investment = await this.investments
        .findOne({
          fundingIdempotencyKey: key,
          status: 'CONFIRMED',
          fundingState: 'PENDING',
        })
        .session(session)
        .exec();
      if (!investment) return null;
      const loan = await this.loans
        .findOne({ id: investment.loanId })
        .session(session)
        .exec();
      if (loan) {
        const reserved = decimalToScaledInteger(
          loan.reservedFundingAmount || toDecimal128(0),
        );
        const amount = decimalToScaledInteger(investment.amount);
        loan.reservedFundingAmount = scaledIntegerToDecimal(
          reserved > amount ? reserved - amount : 0n,
        );
        await loan.save({ session });
      }
      investment.status = 'CANCELLED';
      investment.fundingState = 'FAILED';
      await investment.save({ session });
      await this.auditLogs.create(
        [
          {
            action: 'INVESTMENT_FUNDING_FAILED',
            actorUserId: investment.investorId,
            result: 'FAILED',
            targetId: investment.id,
            targetType: 'INVESTMENT',
            metadata: {
              errorCode:
                error instanceof AppException
                  ? error.code
                  : ErrorCode.FINANCIAL_TRANSFER_FAILED,
            },
          },
        ],
        { session, ordered: true },
      );
    });
  }

  private async ensureInvestorAcceptance(
    investment: Investment,
    loan: Loan,
    offer: Contract,
    session: any,
    smartOtpVerificationReference?: string,
    signature?: {
      signatureHash: string;
      signatureObjectKey: string;
    } | null,
    smartCaSignature?: {
      transactionId: string;
      providerTransactionId?: string;
      signatureHash: string;
      signatureObjectKey?: string;
      signedAt?: Date;
    } | null,
  ): Promise<InvestorAcceptance> {
    const acceptedAt = new Date();
    const acceptanceId = generateCanonicalId('accept');
    const signatureMethod =
      investment.signatureMethod === 'SMART_CA' ? 'SMART_CA' : 'HANDWRITTEN';
    const sigHash =
      signatureMethod === 'SMART_CA'
        ? smartCaSignature?.signatureHash
        : signature?.signatureHash;
    const sigObjectKey =
      signatureMethod === 'SMART_CA'
        ? smartCaSignature?.signatureObjectKey
        : signature?.signatureObjectKey;
    const signedAt =
      signatureMethod === 'SMART_CA'
        ? smartCaSignature?.signedAt ?? acceptedAt
        : acceptedAt;

    const acceptance = await this.investorAcceptances!.findOneAndUpdate(
      { investmentId: investment.id },
      {
        $setOnInsert: {
          acceptanceHash: this.investorAcceptanceHash(
            investment,
            offer,
            acceptedAt,
            sigHash ?? undefined,
          ),
          acceptedAt,
          amount: investment.amount,
          id: acceptanceId,
          investmentId: investment.id,
          investorId: investment.investorId,
          loanId: loan.id,
          loanOfferHash: offer.documentHash,
          loanOfferId: offer.id,
          loanOfferVersion: offer.version,
          verificationMethod: investment.authorizationMethod ?? 'SMART_OTP',
          // Opaque evidence reference only; raw credentials are never persisted.
          verificationReference:
            investment.authorizationMethod === 'AUTO_INVEST_MANDATE'
              ? `auto-invest-mandate:${investment.mandateId}`
              : smartOtpVerificationReference
              ? `smart-otp:${smartOtpVerificationReference}`
              : `smart-otp:${investment.id}`,
          signatureMethod,
          signatureHash: sigHash ?? null,
          signatureObjectKey: sigObjectKey ?? null,
          smartCaTransactionId: smartCaSignature?.transactionId ?? null,
          smartCaProviderTransactionId:
            smartCaSignature?.providerTransactionId ?? null,
          signedAt,
        },
      },
      { returnDocument: 'after', upsert: true, session, setDefaultsOnInsert: true },
    ).exec();
    if (!acceptance) throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    if (
      acceptance.investorId !== investment.investorId ||
      acceptance.loanId !== loan.id ||
      acceptance.loanOfferId !== offer.id ||
      acceptance.loanOfferVersion !== offer.version ||
      acceptance.loanOfferHash !== offer.documentHash ||
      acceptance.amount.toString() !== investment.amount.toString() ||
      acceptance.verificationMethod !== (investment.authorizationMethod ?? 'SMART_OTP') ||
      acceptance.acceptanceHash !==
        this.investorAcceptanceHash(
          investment,
          offer,
          acceptance.acceptedAt,
          acceptance.signatureHash ?? undefined,
        )
    ) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }
    return acceptance;
  }

  private investorAcceptanceHash(
    investment: Investment,
    offer: Contract,
    acceptedAt: Date,
    signatureHash?: string,
  ): string {
    return createHash('sha256')
      .update(
        JSON.stringify({
          amount: investment.amount.toString(),
          investorId: investment.investorId,
          loanId: investment.loanId,
          loanOfferHash: offer.documentHash,
          loanOfferId: offer.id,
          loanOfferVersion: offer.version,
          investmentId: investment.id,
          acceptedAt: acceptedAt.toISOString(),
          ...(signatureHash ? { signatureHash } : {}),
        }),
      )
      .digest('hex');
  }

  private buildFundingConcurrencyFilter(loan: Loan, reserveBefore?: Date): Record<string, unknown> {
    const reservedFundingAmount = loan.reservedFundingAmount || toDecimal128(0);
    const filter: Record<string, unknown> = {
      id: loan.id,
      fundedAmount: loan.fundedAmount,
      status: 'FUNDING',
      fundingStartedAt: { $ne: null },
    };

    if (reserveBefore) {
      if (!loan.fundingExpiresAt) return { ...filter, fundingExpiresAt: { $gt: reserveBefore } };
      filter.fundingExpiresAt = { $gt: reserveBefore };
    }

    if (decimalToScaledInteger(reservedFundingAmount) === 0n) {
      filter.$or = [
        { reservedFundingAmount },
        { reservedFundingAmount: { $exists: false } },
        { reservedFundingAmount: null },
      ];
    } else {
      filter.reservedFundingAmount = reservedFundingAmount;
    }

    return filter;
  }
}
