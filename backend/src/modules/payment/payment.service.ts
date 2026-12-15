import { paymentSemanticFields } from './payment-obligation-semantics';
import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, type PipelineStage } from 'mongoose';
import { createHmac, timingSafeEqual, randomUUID } from 'crypto';
import { decimalToSafeNumber } from '@common/utils/decimal.util';
import { Payment } from './schemas/payment.schema';
import { Loan } from '../loan/schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import { CreateRepaymentDto } from './dto/create-repayment.dto';
import type { PaymentStaffQueryDto } from './dto/payment-staff-query.dto';
import { LoanService } from '../loan/loan.service';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { FinancialMovement } from '@modules/financial-movement/schemas/financial-movement.schema';
import { InvestorRepaymentAllocationService } from './investor-repayment-allocation.service';
import { AuthService } from '@modules/auth/auth.service';

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const PAYOFF_QUOTE_TTL_MS = 2 * 60_000;

type PayoffQuotePayload = {
  quoteId?: string;
  settlement?: Awaited<ReturnType<LoanService['getPayoffQuote']>> &
    Record<string, any>;
  accruedInterest: number;
  borrowerId: string;
  currency: string;
  expiresAt: number;
  lateFees: number;
  loanId: string;
  otherFees: number;
  outstandingPrincipal: number;
  overdueInterest: number;
  totalPayoffAmount: number;
  transactionDate: string;
  settlementInitiator?: 'INVESTOR_REQUEST';
  settlementRequestId?: string;
  investorPlatformFeeTotal?: number;
  investorPlatformFeeAllocations?: Array<{
    investorId: string;
    amount: number;
  }>;
  version: 1 | 2 | 3;
};

type PayoffRequest = {
  idempotencyKey: string;
  quoteToken: string;
  smartOtp: string;
  transactionPin: string;
  settlementRequestId?: string;
  beforeProviderSubmission?: () => Promise<void>;
  trustedSettlementRecovery?: boolean;
  verifiedSettlementConsent?: boolean;
};

@Injectable()
export class PaymentService {
  constructor(
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @InjectModel(FinancialMovement.name)
    private readonly movements: Model<FinancialMovement>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) _users: Model<User>,
    private readonly loanService: LoanService,
    private readonly investorReturns: InvestorRepaymentAllocationService,
    private readonly authService: AuthService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  async listForUser(userId: string) {
    const [payments, movements] = await Promise.all([
      this.payments.find({ userId }).sort({ createdAt: -1 }).exec(),
      this.movements
        .find({
          $or: [
            { fromUserId: userId, type: 'INVESTMENT_FUNDING' },
            {
              toUserId: userId,
              type: { $in: ['INVESTMENT_REFUND', 'BORROWER_DISBURSEMENT'] },
            },
          ],
        })
        .sort({ createdAt: -1 })
        .exec(),
    ]);

    const movementRows = movements.map((movement) => ({
      amount: movement.amount.toString(),
      completedAt: movement.completedAt,
      createdAt: movement.createdAt,
      financialMovementId: movement.id,
      id: movement.id,
      loanId: movement.loanId,
      status: movement.status,
      type: movement.type,
      userId,
    }));
    const borrowerRows = payments.map((payment) =>
      payment.type !== 'REPAYMENT'
        ? payment
        : {
            ...(typeof (payment as any).toJSON === 'function'
              ? (payment as any).toJSON()
              : payment),
            ...paymentSemanticFields(payment),
          },
    );
    return [...borrowerRows, ...movementRows].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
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
          installmentNumber: 1,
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
          earlySettlementFeeAmount: {
            $convert: {
              input: '$earlySettlementFeeAmount',
              to: 'double',
              onError: null,
              onNull: null,
            },
          },
          externalReference: 1,
          allocationStatus: 1,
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
      items: items.map((item) => ({ ...item, ...paymentSemanticFields(item) })),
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

    // Idempotency is resolved before security verification. A lost response
    // must be safely retryable even though Smart OTP is single-use.
    const existing = await this.payments
      .findOne({ clientIdempotencyKey: input.idempotencyKey })
      .exec();
    if (existing) {
      if (
        existing.userId !== userId ||
        existing.loanId !== loan.id ||
        existing.type !== 'REPAYMENT' ||
        (existing.repaymentMode ?? 'INSTALLMENT') !== 'INSTALLMENT' ||
        (existing.installmentNumber != null &&
          existing.installmentNumber !== input.installmentNumber)
      ) {
        throw new AppException(ErrorCode.IDEMPOTENCY_CONFLICT);
      }
      if (existing.status === 'COMPLETED') {
        if (
          existing.principalAmount === null ||
          existing.interestAmount === null
        ) {
          // Money may already be posted while the provider breakdown was unavailable.
          // Recover the original durable repayment; never submit a new debit.
          const recovered = await this.loanService.repayFineractLoan(
            loan.id,
            userId,
            decimalToSafeNumber(existing.amount),
            input.idempotencyKey,
            existing.installmentNumber ?? input.installmentNumber,
          );
          return this.investorReturns.allocateForRepayment(recovered);
        }
        return this.investorReturns.allocateForRepayment(existing);
      }

      // Reuse the original server-side amount. The client can never change a
      // retry into a different debit by changing its request body.
      await this.authService.verifyTransactionPin(userId, input.transactionPin);
      await this.authService.verifySmartOtp(userId, { otp: input.smartOtp });
      return this.withRepaymentLock(
        loan.id,
        userId,
        input.idempotencyKey,
        async () => {
          const payment = await this.loanService.repayFineractLoan(
            loan.id,
            userId,
            decimalToSafeNumber(existing.amount),
            input.idempotencyKey,
            existing.installmentNumber ?? input.installmentNumber,
          );
          return this.investorReturns.allocateForRepayment(
            payment,
            undefined,
            input.idempotencyKey,
          );
        },
      );
    }

    const resolved = await this.loanService.getRepaymentAmountForInstallment(
      loan.id,
      userId,
      input.installmentNumber,
    );
    await this.authService.verifyTransactionPin(userId, input.transactionPin);
    await this.authService.verifySmartOtp(userId, { otp: input.smartOtp });

    return this.withRepaymentLock(
      loan.id,
      userId,
      input.idempotencyKey,
      async () => {
        // Another period or a payoff may have won while the borrower was
        // authenticating. Resolve the official due amount again under the lock.
        const current = await this.loanService.getRepaymentAmountForInstallment(
          loan.id,
          userId,
          input.installmentNumber,
        );
        if (current.amount !== resolved.amount) {
          throw new AppException(ErrorCode.REPAYMENT_INSTALLMENT_INVALID);
        }
        const payment = await this.loanService.repayFineractLoan(
          loan.id,
          userId,
          current.amount,
          input.idempotencyKey,
          input.installmentNumber,
        );
        return this.investorReturns.allocateForRepayment(
          payment,
          undefined,
          input.idempotencyKey,
        );
      },
    );
  }

  async getPayoffQuote(userId: string, loanId: string) {
    const quote = await this.loanService.getPayoffQuote(loanId, userId);
    const calculatedAt = new Date();
    const validUntil = new Date(calculatedAt.getTime() + PAYOFF_QUOTE_TTL_MS);
    const payload: PayoffQuotePayload = {
      accruedInterest: quote.accruedInterest,
      borrowerId: userId,
      currency: quote.currency,
      expiresAt: validUntil.getTime(),
      lateFees: quote.lateFees,
      loanId: quote.loanId,
      otherFees: quote.otherFees,
      outstandingPrincipal: quote.outstandingPrincipal,
      overdueInterest: quote.overdueInterest,
      totalPayoffAmount: quote.totalPayoffAmount,
      transactionDate: quote.transactionDate,
      version: 2,
      quoteId: randomUUID(),
      settlement: quote,
    };
    return {
      ...quote,
      quoteId: payload.quoteId,
      expiresAt: validUntil.toISOString(),
      accruedInterest: payload.accruedInterest,
      calculatedAt: calculatedAt.toISOString(),
      currency: payload.currency,
      lateFees: payload.lateFees,
      loanId: payload.loanId,
      otherFees: payload.otherFees,
      outstandingPrincipal: payload.outstandingPrincipal,
      overdueInterest: payload.overdueInterest,
      quoteToken: this.signPayoffQuote(payload),
      totalPayoffAmount: payload.totalPayoffAmount,
      validUntil: validUntil.toISOString(),
    };
  }

  /** Signed borrower quote for a settlement proposed by current investors. */
  async getInvestorRequestPayoffQuote(
    borrowerId: string,
    loanId: string,
    settlementRequestId: string,
    platformFeePlan: {
      total: number;
      allocations: Array<{ investorId: string; amount: number }>;
    } = { total: 0, allocations: [] },
  ) {
    const base = await this.loanService.getPayoffQuote(loanId, borrowerId);
    const calculatedAt = new Date();
    const validUntil = new Date(calculatedAt.getTime() + PAYOFF_QUOTE_TTL_MS);
    const settlement = {
      ...base,
      earlySettlementFee: 0,
      earlySettlementRate: 0,
      investorEarlySettlementPool: 0,
      platformEarlySettlementShare: 0,
      settlementInitiator: 'INVESTOR_REQUEST' as const,
      settlementRequestId,
      investorPlatformFeeTotal: platformFeePlan.total,
      investorPlatformFeeAllocations: platformFeePlan.allocations.map(
        (item) => ({ ...item }),
      ),
      totalPayoff: base.providerPayoffAmount,
      totalPayoffAmount: base.providerPayoffAmount,
      borrowerPlatformFee: 0,
    };
    const payload: PayoffQuotePayload = {
      accruedInterest: settlement.accruedInterest,
      borrowerId,
      currency: settlement.currency,
      expiresAt: validUntil.getTime(),
      lateFees: settlement.lateFees,
      loanId,
      otherFees: settlement.otherFees,
      outstandingPrincipal: settlement.outstandingPrincipal,
      overdueInterest: settlement.overdueInterest,
      totalPayoffAmount: settlement.providerPayoffAmount,
      transactionDate: settlement.transactionDate,
      version: 3,
      quoteId: randomUUID(),
      settlement,
      settlementInitiator: 'INVESTOR_REQUEST',
      settlementRequestId,
      investorPlatformFeeTotal: platformFeePlan.total,
      investorPlatformFeeAllocations: platformFeePlan.allocations.map(
        (item) => ({ ...item }),
      ),
    };
    return {
      ...settlement,
      calculatedAt: calculatedAt.toISOString(),
      expiresAt: validUntil.toISOString(),
      quoteId: payload.quoteId,
      quoteToken: this.signPayoffQuote(payload),
      validUntil: validUntil.toISOString(),
    };
  }

  async requestFullPayoff(
    userId: string,
    loanId: string,
    input: PayoffRequest,
  ) {
    const loan = await this.loans
      .findOne({ borrowerId: userId, id: loanId })
      .exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);

    // Authenticate the signed quote even on retries; only its expiry may be ignored
    // when the same durable settlement already exists.
    const signedToken = this.verifyPayoffQuote(
      input.quoteToken,
      userId,
      loan.id,
      true,
    );
    if (
      signedToken.settlementInitiator === 'INVESTOR_REQUEST' &&
      (!input.settlementRequestId ||
        signedToken.settlementRequestId !== input.settlementRequestId ||
        !input.beforeProviderSubmission)
    ) {
      throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
    }
    const canonicalKey = signedToken.quoteId
      ? `EARLY_SETTLEMENT:${loan.id}:${signedToken.quoteId}`
      : input.idempotencyKey;
    const existing = await this.payments
      .findOne({ clientIdempotencyKey: canonicalKey })
      .exec();
    if (
      input.trustedSettlementRecovery &&
      (!existing || signedToken.settlementInitiator !== 'INVESTOR_REQUEST')
    ) {
      throw new AppException(ErrorCode.IDEMPOTENCY_CONFLICT);
    }
    if (
      input.trustedSettlementRecovery &&
      existing &&
      existing.status !== 'COMPLETED' &&
      !existing.providerSubmissionStartedAt
    ) {
      const borrowerMovement = existing.financialMovementId
        ? await this.movements
            .findOne({ id: existing.financialMovementId })
            .exec()
        : null;
      if (borrowerMovement?.status !== 'COMPLETED') {
        // Staff recovery may resume money already debited, but can never start
        // a borrower debit without a fresh borrower PIN + Smart OTP action.
        throw new AppException(ErrorCode.IDEMPOTENCY_CONFLICT);
      }
    }
    if (
      input.verifiedSettlementConsent &&
      signedToken.settlementInitiator !== 'INVESTOR_REQUEST'
    ) {
      throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
    }
    let needsQuoteValidation = !existing;
    if (existing) {
      this.assertPayoffIntent(existing, userId, loan.id);
      if (existing.status === 'COMPLETED') {
        if (
          !input.trustedSettlementRecovery &&
          !input.verifiedSettlementConsent
        ) {
          await this.authService.verifyTransactionPin(
            userId,
            input.transactionPin,
          );
          await this.authService.verifySmartOtp(userId, {
            otp: input.smartOtp,
          });
        }
        await this.loanService.repayFineractLoan(
          loan.id,
          userId,
          decimalToSafeNumber(existing.amount),
          canonicalKey,
          undefined,
          {
            mode: 'FULL_PAYOFF',
            transactionDate: existing.payoffTransactionDate ?? undefined,
            settlementInitiator: signedToken.settlementInitiator,
          },
        );
        const allocated =
          await this.investorReturns.allocateForRepayment(existing);
        return this.payoffResult(loan.id, allocated);
      }
      // A failed attempt with no completed borrower debit must still revalidate
      // its original quote. Recovery may ignore expiry only after money moved.
      if (!existing.providerSubmissionStartedAt) {
        const movement = existing.financialMovementId
          ? await this.movements
              .findOne({ id: existing.financialMovementId })
              .exec()
          : null;
        if (movement?.status !== 'COMPLETED') {
          needsQuoteValidation = true;
          const valid = this.verifyPayoffQuote(
            input.quoteToken,
            userId,
            loan.id,
          );
          const latest = await this.loanService.getPayoffQuote(
            loan.id,
            userId,
            valid.transactionDate,
          );
          if (!this.samePayoffAmount(valid, latest))
            throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
        }
      }
    }
    const token = needsQuoteValidation
      ? this.verifyPayoffQuote(input.quoteToken, userId, loan.id)
      : null;
    if (token) {
      const latestQuote = await this.loanService.getPayoffQuote(
        loan.id,
        userId,
        token.transactionDate,
      );
      if (!this.samePayoffAmount(token, latestQuote)) {
        throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
      }
    }

    if (!input.trustedSettlementRecovery && !input.verifiedSettlementConsent) {
      await this.authService.verifyTransactionPin(userId, input.transactionPin);
      await this.authService.verifySmartOtp(userId, { otp: input.smartOtp });
    }

    return this.withRepaymentLock(
      loan.id,
      userId,
      canonicalKey,
      async () => {
        let amount: number;
        let transactionDate: string;
        if (existing) {
          if (token) {
            const latest = await this.loanService.getPayoffQuote(
              loan.id,
              userId,
              token.transactionDate,
            );
            if (!this.samePayoffAmount(token, latest))
              throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
          }
          amount = decimalToSafeNumber(existing.amount);
          transactionDate = existing.payoffTransactionDate ?? '';
          if (!transactionDate) {
            throw new AppException(
              ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
            );
          }
        } else if (token) {
          if (token.expiresAt <= Date.now())
            throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
          const latestQuote = await this.loanService.getPayoffQuote(
            loan.id,
            userId,
            token.transactionDate,
          );
          if (!this.samePayoffAmount(token, latestQuote)) {
            throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
          }
          amount = token.totalPayoffAmount;
          transactionDate = token.transactionDate;
        } else {
          throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
        }

        if (token && token.expiresAt <= Date.now())
          throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
        const payment = await this.loanService.repayFineractLoan(
          loan.id,
          userId,
          amount,
          canonicalKey,
          undefined,
          {
            mode: 'FULL_PAYOFF',
            transactionDate,
            quoteId: signedToken.quoteId,
            settlement: existing?.payoffSnapshot ?? token?.settlement,
            settlementInitiator: signedToken.settlementInitiator,
            beforeProviderSubmission: input.beforeProviderSubmission,
          },
        );
        const allocated = await this.investorReturns.allocateForRepayment(
          payment,
          undefined,
          canonicalKey,
        );
        return this.payoffResult(loan.id, allocated);
      },
      Boolean(existing),
    );
  }

  private async payoffResult(loanId: string, payment: Payment) {
    const loan: any = await this.loans.findOne({ id: loanId }).exec();
    return {
      success: payment.status === 'COMPLETED' && loan?.status === 'COMPLETED',
      allocationStatus: payment.allocationStatus,
      quoteId: payment.payoffQuoteId,
      loanId,
      paymentId: payment.id,
      paidAmount: decimalToSafeNumber(payment.amount),
      loanStatus: loan?.status ?? null,
      paidOffAt: payment.completedAt ?? null,
      remainingBalance:
        loan && loan.status === 'COMPLETED'
          ? 0
          : decimalToSafeNumber(loan?.outstandingPrincipal ?? 0),
    };
  }

  private assertPayoffIntent(payment: Payment, userId: string, loanId: string) {
    if (
      payment.userId !== userId ||
      payment.loanId !== loanId ||
      payment.type !== 'REPAYMENT' ||
      (payment.repaymentMode ?? 'INSTALLMENT') !== 'FULL_PAYOFF'
    ) {
      throw new AppException(ErrorCode.IDEMPOTENCY_CONFLICT);
    }
  }

  private samePayoffAmount(
    token: PayoffQuotePayload,
    quote: Awaited<ReturnType<LoanService['getPayoffQuote']>>,
  ) {
    if (token.settlementInitiator === 'INVESTOR_REQUEST') {
      const plan = token.investorPlatformFeeAllocations ?? [];
      const planIsValid =
        Number.isSafeInteger(token.investorPlatformFeeTotal) &&
        (token.investorPlatformFeeTotal ?? -1) >= 0 &&
        plan.every(
          (item) =>
            Number.isSafeInteger(item.amount) &&
            item.amount >= 0 &&
            Boolean(item.investorId),
        ) &&
        new Set(plan.map((item) => item.investorId)).size === plan.length &&
        plan.reduce((sum, item) => sum + item.amount, 0) ===
          token.investorPlatformFeeTotal &&
        JSON.stringify(plan) ===
          JSON.stringify(token.settlement?.investorPlatformFeeAllocations) &&
        token.settlement?.investorPlatformFeeTotal ===
          token.investorPlatformFeeTotal;
      return (
        token.settlementRequestId === token.settlement?.settlementRequestId &&
        planIsValid &&
        token.settlement?.earlySettlementFee === 0 &&
        token.settlement?.settlementInitiator === 'INVESTOR_REQUEST' &&
        token.settlement?.totalPayoffAmount === quote.providerPayoffAmount &&
        token.totalPayoffAmount === quote.providerPayoffAmount &&
        token.accruedInterest === quote.accruedInterest &&
        token.lateFees === quote.lateFees &&
        token.otherFees === quote.otherFees &&
        token.outstandingPrincipal === quote.outstandingPrincipal &&
        token.overdueInterest === quote.overdueInterest
      );
    }
    return (
      (!token.settlement ||
        (token.settlement.earlySettlementFee === quote.earlySettlementFee &&
          token.settlement.policyVersion === quote.policyVersion &&
          token.settlement.earlySettlementRate ===
            quote.earlySettlementRate)) &&
      token.accruedInterest === quote.accruedInterest &&
      token.lateFees === quote.lateFees &&
      token.otherFees === quote.otherFees &&
      token.outstandingPrincipal === quote.outstandingPrincipal &&
      token.overdueInterest === quote.overdueInterest &&
      token.totalPayoffAmount === quote.totalPayoffAmount
    );
  }

  private signPayoffQuote(payload: PayoffQuotePayload) {
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = createHmac('sha256', this.quoteSecret())
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${signature}`;
  }

  private verifyPayoffQuote(
    token: string,
    userId: string,
    loanId: string,
    allowExpired = false,
  ) {
    const [encoded, signature, extra] = String(token ?? '').split('.');
    if (!encoded || !signature || extra) {
      throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
    }
    const expected = createHmac('sha256', this.quoteSecret())
      .update(encoded)
      .digest();
    let supplied: Buffer;
    try {
      supplied = Buffer.from(signature, 'base64url');
    } catch {
      throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
    }
    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    ) {
      throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
    }
    let payload: PayoffQuotePayload;
    try {
      payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    } catch {
      throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
    }
    const amounts = [
      payload.accruedInterest,
      payload.lateFees,
      payload.otherFees,
      payload.outstandingPrincipal,
      payload.overdueInterest,
      payload.totalPayoffAmount,
    ];
    if (
      ![1, 2, 3].includes(payload.version) ||
      (payload.version === 2 && (!payload.quoteId || !payload.settlement)) ||
      (payload.version === 3 &&
        (payload.settlementInitiator !== 'INVESTOR_REQUEST' ||
          !payload.settlementRequestId ||
          !payload.quoteId ||
          !payload.settlement ||
          !Number.isSafeInteger(payload.investorPlatformFeeTotal) ||
          !Array.isArray(payload.investorPlatformFeeAllocations) ||
          payload.settlement.earlySettlementFee !== 0 ||
          payload.settlement.settlementRequestId !==
            payload.settlementRequestId)) ||
      payload.borrowerId !== userId ||
      payload.loanId !== loanId ||
      !Number.isSafeInteger(payload.expiresAt) ||
      (!allowExpired && payload.expiresAt <= Date.now()) ||
      !payload.transactionDate ||
      amounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0)
    ) {
      throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
    }
    return payload;
  }

  private quoteSecret() {
    const secret =
      this.config?.get<string>('auth.jwtSecret') ?? process.env.JWT_SECRET;
    if (!secret) throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
    return secret;
  }

  private async withRepaymentLock<T>(
    loanId: string,
    borrowerId: string,
    idempotencyKey: string,
    operation: () => Promise<T>,
    recoverPayoff = false,
  ): Promise<T> {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - PAYOFF_QUOTE_TTL_MS);
    const allowedStatuses: Loan['status'][] = recoverPayoff
      ? ['ACTIVE', 'OVERDUE', 'COMPLETED']
      : ['ACTIVE', 'OVERDUE'];
    const acquired = await this.loans
      .findOneAndUpdate(
        {
          id: loanId,
          borrowerId,
          status: { $in: allowedStatuses },
          $or: [
            { repaymentOperationKey: null },
            { repaymentOperationKey: { $exists: false } },
          ],
        },
        {
          $set: {
            repaymentOperationKey: idempotencyKey,
            repaymentOperationAt: now,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    let lock = acquired;

    if (!lock) {
      const current: any = await this.loans
        .findOne({ id: loanId, borrowerId })
        .exec();
      if (!current) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
      if (!allowedStatuses.includes(current.status)) {
        throw new AppException(ErrorCode.LOAN_NOT_ACTIVE);
      }
      const currentKey = current.repaymentOperationKey;
      const currentAt = current.repaymentOperationAt
        ? new Date(current.repaymentOperationAt)
        : null;
      if (!currentKey || !currentAt || currentAt >= staleBefore) {
        throw new AppException(ErrorCode.REPAYMENT_IN_PROGRESS);
      }
      // Investment transfers share this loan lock. Only the transfer recovery
      // path may take over its lease; a stale repayment must never steal it.
      if (
        currentKey.startsWith('INVESTMENT_TRANSFER:') ||
        currentKey.startsWith('INVESTOR_ALLOCATION:')
      ) {
        throw new AppException(ErrorCode.REPAYMENT_IN_PROGRESS);
      }
      if (currentKey !== idempotencyKey) {
        const prior = await this.payments
          .findOne({ clientIdempotencyKey: currentKey })
          .exec();
        if (prior?.status === 'PROCESSING') {
          throw new AppException(ErrorCode.REPAYMENT_IN_PROGRESS);
        }
      }
      lock = await this.loans
        .findOneAndUpdate(
          {
            id: loanId,
            borrowerId,
            status: { $in: allowedStatuses },
            repaymentOperationKey: currentKey,
            repaymentOperationAt: current.repaymentOperationAt,
          },
          {
            $set: {
              repaymentOperationKey: idempotencyKey,
              repaymentOperationAt: now,
            },
          },
          { returnDocument: 'after' },
        )
        .exec();
      if (!lock) throw new AppException(ErrorCode.REPAYMENT_IN_PROGRESS);
    }

    let retainLock = false;
    try {
      return await operation();
    } catch (error) {
      retainLock =
        error instanceof AppException &&
        error.code === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION;
      throw error;
    } finally {
      if (!retainLock) {
        const durablePayment = await this.payments
          .findOne({ clientIdempotencyKey: idempotencyKey })
          .exec();
        retainLock =
          durablePayment?.status === 'PROCESSING' &&
          durablePayment.repaymentMode === 'FULL_PAYOFF';
      }
      if (!retainLock) {
        await this.loans
          .updateOne(
            { id: loanId, borrowerId, repaymentOperationKey: idempotencyKey },
            { $unset: { repaymentOperationKey: 1, repaymentOperationAt: 1 } },
          )
          .exec();
      }
    }
  }

  retryInvestorReturn(paymentId: string) {
    return this.investorReturns.retryInvestorReturn(paymentId);
  }

  reconcileRepayment(repaymentId: string) {
    return this.investorReturns.reconcileRepayment(repaymentId);
  }
}
