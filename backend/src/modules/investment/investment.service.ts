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
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { FineractService } from '@modules/fineract/fineract.service';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { BankingService } from '@modules/banking/banking.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { LoanService } from '@modules/loan/loan.service';
import { ContractService } from '@modules/contract/contract.service';

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const COMMITTED_INVESTMENT_STATUSES = [
  'CONFIRMED',
  'ACTIVE',
  'COMPLETED',
] as const;

@Injectable()
export class InvestmentService {
  private readonly logger = new Logger(InvestmentService.name);

  constructor(
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly transactions: TransactionManagerService,
    private readonly fineract: FineractService,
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
    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      match.$or = [
        { investorId: pattern },
        { loanId: pattern },
        { blockchainTxId: pattern },
      ];
    }

    const pipeline: PipelineStage[] = [
      { $match: match },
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
          loanStatus: '$loan.status',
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
          blockchainTxId: 1,
          createdAt: 1,
        },
      },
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
              status: { $in: [...COMMITTED_INVESTMENT_STATUSES] },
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
    if (!this.financialMovements || !this.banking) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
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

    let sourceSavingsAccountId = input.sourceSavingsAccountId;
    if (!sourceSavingsAccountId) {
      sourceSavingsAccountId =
        (await this.banking.getDefaultBankAccount(investorId))?.id;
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
      const repaired = await this.banking.ensureDefaultSavingsAccountForUser(
        investorId,
      );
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
    let idempotencyKey =
      input.idempotencyKey?.trim() ||
      `investment-funding:${investorId}:${loanId}:${input.amount}`;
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
      const sourceChanged =
        existing.sourceSavingsAccountId != null &&
        existing.sourceSavingsAccountId !== sourceSavingsAccountId;
      if (
        existing.investorId !== investorId ||
        existing.loanId !== initialLoan.id ||
        Number(existing.amount.toString()) !== input.amount ||
        (sourceChanged && !['PENDING', 'FAILED'].includes(existing.status))
      ) {
        throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID, {
          message: 'Idempotency key is already bound to another investment',
        });
      }
      if (
        ['CONFIRMED', 'ACTIVE', 'COMPLETED', 'REFUNDED'].includes(
          existing.status,
        )
      ) {
        return existing;
      }
      if (existing.status === 'FAILED') {
        await this.requeueFailedFunding(existing, sourceSavingsAccountId);
      }
      await this.financialMovements.createPending({
        amount: Number(existing.amount.toString()),
        currency: initialLoan.currency ?? sourceAccount.currencyCode ?? 'VND',
        fromSavingsAccountId:
          existing.sourceSavingsAccountId ?? sourceSavingsAccountId,
        fromUserId: investorId,
        idempotencyKey,
        investmentId: existing.id,
        loanId: initialLoan.id,
        toSavingsAccountId: this.fineract.getSettlementSavingsAccountId(),
        toUserId: null,
        type: 'INVESTMENT_FUNDING',
      });
      try {
        const finalized = await this.completeFunding(
          investorId,
          idempotencyKey,
          Number(existing.amount.toString()),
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

      const amount = toDecimal128(input.amount);
      const fundedMinor = decimalToScaledInteger(
        loan.fundedAmount || toDecimal128(0),
      );
      const reservedMinor = decimalToScaledInteger(
        loan.reservedFundingAmount || toDecimal128(0),
      );
      const amountMinor = decimalToScaledInteger(amount);
      const principalMinor = decimalToScaledInteger(loan.amount);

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
        this.buildFundingConcurrencyFilter(loan),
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
        contractStatus: 'ACTIVE',
        fundingIdempotencyKey: idempotencyKey,
        investorId,
        loanId: loan.id,
        sourceSavingsAccountId,
        signatureMethod: input.signatureMethod || 'HANDWRITTEN',
        signedAt: new Date(),
        status: 'PENDING',
      });
      await investment.save({ session });

      const movement = await this.financialMovements!.createPending(
        {
          amount: input.amount,
          currency: loan.currency ?? sourceAccount.currencyCode ?? 'VND',
          fromSavingsAccountId: sourceSavingsAccountId,
          fromUserId: investorId,
          idempotencyKey,
          investmentId: investment.id,
          loanId: loan.id,
          toSavingsAccountId: this.fineract.getSettlementSavingsAccountId(),
          toUserId: null,
          type: 'INVESTMENT_FUNDING',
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

    try {
      const finalized = await this.completeFunding(
        investorId,
        idempotencyKey,
        input.amount,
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
    if (!this.financialMovements || !this.banking) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
    }
    const investment = await this.investments
      .findOne({ id: investmentId })
      .exec();
    if (!investment) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
    const loan = await this.loans.findOne({ id: investment.loanId }).exec();
    if (!loan || !['CANCELLED', 'REJECTED'].includes(loan.status)) {
      throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID, {
        message:
          'Investment can only be refunded after loan cancellation or rejection',
      });
    }
    if (investment.status === 'REFUNDED') return investment;
    if (!['CONFIRMED', 'ACTIVE', 'COMPLETED'].includes(investment.status)) {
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
      if (current.status === 'REFUNDED') return current;
      current.refundMovementId = movement.id;
      current.status = 'REFUNDED';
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
    if (
      ['CONFIRMED', 'ACTIVE', 'COMPLETED', 'REFUNDED'].includes(
        investment.status,
      )
    ) {
      return investment;
    }
    if (
      !investment.fundingIdempotencyKey ||
      !investment.sourceSavingsAccountId
    ) {
      throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID);
    }
    if (investment.status === 'FAILED') {
      await this.requeueFailedFunding(
        investment,
        investment.sourceSavingsAccountId,
      );
    }
    const loan = await this.loans.findOne({ id: investment.loanId }).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    await this.financialMovements.createPending({
      amount: decimalToSafeNumber(investment.amount),
      currency: loan.currency ?? 'VND',
      fromSavingsAccountId: investment.sourceSavingsAccountId,
      fromUserId: investment.investorId,
      idempotencyKey: investment.fundingIdempotencyKey,
      investmentId: investment.id,
      loanId: loan.id,
      toSavingsAccountId: this.fineract.getSettlementSavingsAccountId(),
      toUserId: null,
      type: 'INVESTMENT_FUNDING',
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
        status: { $in: ['PENDING', 'FAILED'] },
      })
      .sort({ createdAt: -1 })
      .exec();
  }

  private async completeFunding(
    investorId: string,
    idempotencyKey: string,
    amount: number,
  ) {
    const transfer = await this.financialMovements!.execute(idempotencyKey);
    if (!transfer.completed) {
      throw new AppException(
        ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
      );
    }
    return this.finalizeFunding(investorId, idempotencyKey, amount);
  }

  private async orchestrateIfFullyFunded(finalized: {
    investment: Investment;
    loanId: string;
    loanStatus?: string;
  }) {
    if (finalized.loanStatus === 'FUNDED' && this.loanService) {
      try {
        const loan = await this.loans
          .findOne({ id: finalized.loanId })
          .select('borrowerId')
          .lean()
          .exec();
        if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
        if (!this.contractService) {
          this.logger.warn(
            `Funded contract service unavailable for ${finalized.loanId}; orchestration deferred`,
          );
          return;
        }
        const fundedContract = await this.contractService.createForLoan(
          loan.borrowerId,
          finalized.loanId,
        );
        if (fundedContract.status !== 'ACTIVE') {
          this.logger.log(
            `Funded loan ${finalized.loanId} is waiting for the borrower contract signature`,
          );
          return;
        }
        await this.loanService.orchestrateFundedLoan(
          finalized.loanId,
          finalized.investment.investorId,
        );
      } catch (error: unknown) {
        this.logger.error(
          `Funded loan orchestration deferred for ${finalized.loanId}: ${
            error instanceof AppException ? error.code : 'UNKNOWN_ERROR'
          }`,
        );
      }
    }
  }

  private async requeueFailedFunding(
    existing: Investment,
    sourceSavingsAccountId: string,
  ) {
    await this.transactions.runInTransaction(async (session) => {
      const investment = await this.investments
        .findOne({ id: existing.id, status: 'FAILED' })
        .session(session)
        .exec();
      if (!investment) return null;
      const loan = await this.loans
        .findOne({ id: investment.loanId })
        .session(session)
        .exec();
      if (!loan || loan.status !== 'FUNDING') {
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
        this.buildFundingConcurrencyFilter(loan),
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
      investment.status = 'PENDING';
      await investment.save({ session });
    });
  }

  private async finalizeFunding(
    investorId: string,
    idempotencyKey: string,
    amountValue: number,
  ) {
    return this.transactions.runInTransaction(async (session) => {
      const investment = await this.investments
        .findOne({ fundingIdempotencyKey: idempotencyKey })
        .session(session)
        .exec();
      if (!investment) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
      if (investment.status === 'CONFIRMED') {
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
        .findOne({ fundingIdempotencyKey: key, status: 'PENDING' })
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
      investment.status = 'FAILED';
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

  private buildFundingConcurrencyFilter(loan: Loan): Record<string, unknown> {
    const reservedFundingAmount =
      loan.reservedFundingAmount || toDecimal128(0);
    const filter: Record<string, unknown> = {
      id: loan.id,
      fundedAmount: loan.fundedAmount,
      status: 'FUNDING',
    };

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
