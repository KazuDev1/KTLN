import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decimalToSafeNumber, toDecimal128 } from '@common/utils/decimal.util';
import { BankingService } from '@modules/banking/banking.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { FineractService } from '@modules/fineract/fineract.service';
import { borrowerLoanQuery } from '@modules/loan/borrower-loan.repository';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import { Model, type HydratedDocument } from 'mongoose';
import { formatFineractDate } from './fineract-date';
import { LoanPayoffService } from './loan-payoff.service';
import {
  asRecord,
  LoanRepaymentReconciliationService,
} from './loan-repayment-reconciliation.service';
import { LoanRepaymentScheduleService } from './loan-repayment-schedule.service';
import { LoanServicingService } from './loan-servicing.service';
import { Loan } from './schemas/loan.schema';

type RepaymentOptions = {
  mode?: 'INSTALLMENT' | 'FULL_PAYOFF';
  transactionDate?: string;
  quoteId?: string;
  settlement?:
    (Record<string, unknown> & { earlySettlementFee?: number | string }) | null;
  settlementInitiator?: 'BORROWER' | 'INVESTOR_REQUEST';
  beforeProviderSubmission?: () => Promise<void>;
};
type RepaymentContext = {
  loan: Loan;
  fineractLoanId: string;
  borrowerId: string;
  amount: number;
  clientIdempotencyKey: string;
  installmentNumber?: number;
  options: RepaymentOptions;
  repaymentMode: Payment['repaymentMode'];
  transactionDate: string;
  idempotencyKey: string;
};
type PaymentDocument = HydratedDocument<Payment>;

@Injectable()
export class LoanRepaymentService {
  private readonly logger = new Logger(LoanRepaymentService.name);
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    private readonly loanRepaymentSchedule: LoanRepaymentScheduleService,
    private readonly loanPayoff: LoanPayoffService,
    private readonly loanRepaymentReconciliation: LoanRepaymentReconciliationService,
    @Optional()
    @Inject(BankingService)
    private readonly banking: BankingService | undefined,
    @Optional()
    @Inject(FinancialMovementService)
    private readonly financialMovements: FinancialMovementService | undefined,
    private readonly fineract: FineractService,
    private readonly servicing: LoanServicingService,
  ) {}

  async repayFineractLoan(
    loanId: string,
    borrowerId: string,
    amount: number,
    clientIdempotencyKey: string,
    installmentNumber?: number,
    options: RepaymentOptions = {},
  ) {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new AppException(ErrorCode.INVALID_DECIMAL_VALUE, {
        message: 'VND repayment amount must be a positive integer',
      });
    }
    const loan = await borrowerLoanQuery(this.loans, loanId, borrowerId).exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }
    const repaymentMode = options.mode ?? 'INSTALLMENT';
    const transactionDate =
      options.transactionDate ?? formatFineractDate(new Date());
    const idempotencyKey = this.scopedRepaymentIdempotencyKey(
      borrowerId,
      loan.id,
      amount,
      clientIdempotencyKey,
      repaymentMode,
    );
    let payment = await this.payments
      .findOne({
        $or: [
          { clientIdempotencyKey },
          { externalReference: idempotencyKey },
          // Supports in-flight records created before scoped client keys.
          { externalReference: clientIdempotencyKey },
        ],
      })
      .exec();
    if (payment) {
      this.assertRepaymentIdempotency(
        payment,
        borrowerId,
        loan.id,
        amount,
        installmentNumber,
        repaymentMode,
      );
    }
    if (!payment && !['ACTIVE', 'OVERDUE'].includes(loan.status)) {
      throw new AppException(ErrorCode.LOAN_NOT_ACTIVE);
    }
    if (!loan.fineractLoanId) {
      throw new AppException(ErrorCode.LOAN_NOT_PROVISIONED);
    }
    const context: RepaymentContext = {
      loan,
      fineractLoanId: loan.fineractLoanId,
      borrowerId,
      amount,
      clientIdempotencyKey,
      installmentNumber,
      options,
      repaymentMode,
      transactionDate,
      idempotencyKey,
    };
    if (!payment) await this.validateNewRepayment(context);
    if (payment) {
      if (repaymentMode === 'FULL_PAYOFF' && payment.repaymentRefunded)
        throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
      if (payment.status === 'COMPLETED') {
        await this.loanRepaymentReconciliation.recoverRepaymentBreakdown(
          payment,
          loan.fineractLoanId,
        );
        return payment;
      }
    } else {
      payment = await this.createRepayment(context);
    }

    const providerAmount =
      amount - Number(payment.earlySettlementFeeAmount?.toString() ?? 0);

    if (payment.status !== 'PROCESSING') {
      payment.status = 'PROCESSING';
      await payment.save();
    }

    const transfer = await this.transferRepayment(context, payment);
    try {
      const result = await this.submitRepayment(context, payment);
      return await this.completeRepayment(
        context,
        payment,
        providerAmount,
        result,
      );
    } catch {
      return this.reconcileOrRefund(context, payment, providerAmount, transfer);
    }
  }

  private async validateNewRepayment(context: RepaymentContext) {
    const {
      loan,
      borrowerId,
      installmentNumber,
      amount,
      options,
      transactionDate,
      repaymentMode,
    } = context;
    if (installmentNumber != null) {
      const scheduled =
        await this.loanRepaymentSchedule.getRepaymentAmountForInstallment(
          loan.id,
          borrowerId,
          installmentNumber,
        );
      if (scheduled.amount !== amount) {
        throw new AppException(ErrorCode.REPAYMENT_INSTALLMENT_INVALID);
      }
    }
    if (repaymentMode === 'FULL_PAYOFF') {
      const quote = await this.loanPayoff.getPayoffQuote(
        loan.id,
        borrowerId,
        transactionDate,
      );
      const expectedAmount =
        options.settlementInitiator === 'INVESTOR_REQUEST'
          ? quote.providerPayoffAmount
          : quote.totalPayoffAmount;
      if (expectedAmount !== amount) {
        throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
      }
      if (
        options.settlementInitiator === 'INVESTOR_REQUEST' &&
        (options.settlement?.settlementInitiator !== 'INVESTOR_REQUEST' ||
          options.settlement?.earlySettlementFee !== 0 ||
          options.settlement?.totalPayoffAmount !== quote.providerPayoffAmount)
      ) {
        throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
      }
      if (
        options.settlementInitiator !== 'INVESTOR_REQUEST' &&
        quote.earlySettlementFee > 0 &&
        (!options.quoteId ||
          options.settlement?.earlySettlementFee !== quote.earlySettlementFee)
      ) {
        throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
      }
    }
  }

  private async createRepayment(context: RepaymentContext) {
    const {
      loan,
      borrowerId,
      installmentNumber,
      amount,
      options,
      transactionDate,
      repaymentMode,
      clientIdempotencyKey,
      idempotencyKey,
    } = context;
    let payment: PaymentDocument | null;
    try {
      payment = await this.payments.create({
        allocationStatus: null,
        payoffQuoteId: options.quoteId ?? null,
        payoffSnapshot: options.settlement ?? null,
        earlySettlementFeeAmount: toDecimal128(
          options.settlement?.earlySettlementFee ?? 0,
          0,
        ),
        amount: toDecimal128(amount),
        clientIdempotencyKey,
        externalReference: idempotencyKey,
        idempotencyKey,
        userId: borrowerId,
        loanId: loan.id,
        installmentNumber: installmentNumber ?? null,
        repaymentMode,
        payoffTransactionDate:
          repaymentMode === 'FULL_PAYOFF' ? transactionDate : null,
        type: 'REPAYMENT',
        status: 'PROCESSING',
      });
    } catch (error: unknown) {
      if ((error as { code?: number }).code !== 11000) throw error;
      payment = await this.payments
        .findOne({
          $or: [
            { clientIdempotencyKey },
            { externalReference: idempotencyKey },
          ],
        })
        .exec();
      if (!payment) throw error;
      this.assertRepaymentIdempotency(
        payment,
        borrowerId,
        loan.id,
        amount,
        installmentNumber,
        repaymentMode,
      );
    }
    return payment;
  }

  private async transferRepayment(
    context: RepaymentContext,
    payment: PaymentDocument,
  ) {
    const { loan, borrowerId, amount, options, repaymentMode, idempotencyKey } =
      context;
    if (!this.banking || !this.financialMovements) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
    }

    const source =
      repaymentMode === 'FULL_PAYOFF' && payment.sourceSavingsAccountId
        ? await this.fineract
            .getSavingsAccount(payment.sourceSavingsAccountId)
            .then((account) =>
              account ? { ...account, currency: account.currencyCode } : null,
            )
        : await this.banking.getDefaultBankAccount(borrowerId);
    if (!source) {
      payment.status = 'FAILED';
      payment.allocationStatus = 'FAILED';
      await payment.save();
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    }
    const settlementAccountId = this.fineract.getSettlementSavingsAccountId();
    const repaymentMovementKey = `borrower-repayment:${loan.id}:${idempotencyKey}`;
    const repaymentMovement = await this.financialMovements.createPending({
      amount,
      currency: loan.currency ?? source.currency ?? 'VND',
      fromSavingsAccountId: source.id,
      fromUserId: borrowerId,
      idempotencyKey: repaymentMovementKey,
      loanId: loan.id,
      toSavingsAccountId: settlementAccountId,
      toUserId: null,
      type: 'BORROWER_REPAYMENT',
    });
    payment.financialMovementId = repaymentMovement.id;
    payment.sourceSavingsAccountId = source.id;
    payment.sourceSettlementAccountId = settlementAccountId;
    payment.idempotencyKey = idempotencyKey;
    await payment.save();

    try {
      const transfer =
        await this.financialMovements.execute(repaymentMovementKey);
      if (!transfer.completed) {
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
    } catch (error: unknown) {
      if (
        error instanceof AppException &&
        error.code === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION
      ) {
        throw error;
      }
      payment.status = 'FAILED';
      payment.allocationStatus = 'FAILED';
      await payment.save();
      throw error;
    }

    // Investor-requested settlement fee movements must be durable before the
    // provider foreclosure starts. If one of those movements is ambiguous,
    // leave the borrower repayment in reconciliation; never foreclose first.
    if (options.beforeProviderSubmission) {
      try {
        await options.beforeProviderSubmission();
      } catch {
        payment.status = 'PROCESSING';
        payment.allocationStatus = 'RECONCILIATION_REQUIRED';
        await payment.save();
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
    }

    return { source, settlementAccountId };
  }

  private async submitRepayment(
    context: RepaymentContext,
    payment: PaymentDocument,
  ) {
    const {
      fineractLoanId,
      amount,
      transactionDate,
      repaymentMode,
      idempotencyKey,
    } = context;
    const dateStr = payment.payoffTransactionDate ?? transactionDate;

    const existingCoreTransaction =
      await this.loanRepaymentReconciliation.findRepaymentTransaction(
        fineractLoanId,
        idempotencyKey,
      );
    let repaymentResult: unknown =
      existingCoreTransaction.transaction ?? payment.providerSettlementEvidence;
    if (!repaymentResult) {
      if (
        repaymentMode === 'FULL_PAYOFF' &&
        payment.providerSubmissionStartedAt
      ) {
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
      if (repaymentMode === 'FULL_PAYOFF') {
        payment.providerSubmissionStartedAt = new Date();
        await payment.save();
      }
      repaymentResult =
        repaymentMode === 'FULL_PAYOFF'
          ? await this.fineract.forecloseLoan(fineractLoanId, {
              transactionDate: dateStr,
              externalId: idempotencyKey,
            })
          : await this.fineract.repayLoan(fineractLoanId, {
              transactionDate: dateStr,
              transactionAmount: amount,
              externalId: idempotencyKey,
            });
    }

    if (repaymentMode === 'FULL_PAYOFF') {
      payment.providerSettlementEvidence = asRecord(repaymentResult) ?? null;
      await payment.save();
    }

    return repaymentResult;
  }

  private async completeRepayment(
    context: RepaymentContext,
    payment: PaymentDocument,
    providerAmount: number,
    repaymentResult: unknown,
  ) {
    const { loan, fineractLoanId, repaymentMode, idempotencyKey } = context;
    const resolved =
      await this.loanRepaymentReconciliation.resolveRepaymentTransaction(
        fineractLoanId,
        idempotencyKey,
        repaymentResult,
      );
    const breakdown =
      this.loanRepaymentReconciliation.extractRepaymentBreakdown(
        resolved.transaction,
      );
    if (
      !breakdown ||
      (repaymentMode === 'FULL_PAYOFF' && breakdown.amount !== providerAmount)
    ) {
      payment.status = 'COMPLETED';
      payment.completedAt = payment.completedAt ?? new Date();
      payment.allocationStatus = 'RECONCILIATION_REQUIRED';
      payment.fineractRepaymentTransactionId =
        this.loanRepaymentReconciliation.transactionId(resolved.transaction);
      await payment.save();
      await this.servicing.syncLoanServicing(loan.id);
      return payment;
    }

    payment.status = 'COMPLETED';
    payment.completedAt = payment.completedAt ?? new Date();
    payment.allocationStatus = 'PENDING';
    payment.fineractRepaymentTransactionId = breakdown.transactionId;
    payment.principalAmount = toDecimal128(breakdown.principal, 0);
    payment.interestAmount = toDecimal128(breakdown.interest, 0);
    payment.feeAmount = toDecimal128(breakdown.fee, 0);
    payment.penaltyAmount = toDecimal128(breakdown.penalty, 0);
    await payment.save();

    if (repaymentMode === 'FULL_PAYOFF') {
      // The successful Fineract foreclosure response is the durable evidence
      // that every remaining obligation was closed. Keep Mongo aligned even
      // if the subsequent read-after-write sync is temporarily unavailable.
      await this.loans
        .updateOne(
          { id: loan.id, status: { $in: ['ACTIVE', 'OVERDUE'] } },
          {
            $set: {
              status: 'COMPLETED',
              outstandingPrincipal: toDecimal128(0),
            },
          },
        )
        .exec();
    }

    await this.servicing.syncLoanServicing(loan.id);

    return payment;
  }

  private async reconcileOrRefund(
    context: RepaymentContext,
    payment: PaymentDocument,
    providerAmount: number,
    transfer: Awaited<ReturnType<LoanRepaymentService['transferRepayment']>>,
  ) {
    const {
      loan,
      borrowerId,
      amount,
      fineractLoanId,
      repaymentMode,
      idempotencyKey,
    } = context;
    const { source, settlementAccountId } = transfer;
    this.logger.error('Repayment failed for [redacted]');
    const reconciled =
      await this.loanRepaymentReconciliation.findRepaymentTransaction(
        fineractLoanId,
        idempotencyKey,
      );
    if (reconciled.transaction) {
      const breakdown =
        this.loanRepaymentReconciliation.extractRepaymentBreakdown(
          reconciled.transaction,
        );
      if (
        breakdown &&
        (repaymentMode !== 'FULL_PAYOFF' || breakdown.amount === providerAmount)
      ) {
        payment.status = 'COMPLETED';
        payment.completedAt = payment.completedAt ?? new Date();
        payment.allocationStatus = 'PENDING';
        payment.fineractRepaymentTransactionId = breakdown.transactionId;
        payment.principalAmount = toDecimal128(breakdown.principal);
        payment.interestAmount = toDecimal128(breakdown.interest);
        payment.feeAmount = toDecimal128(breakdown.fee);
        payment.penaltyAmount = toDecimal128(breakdown.penalty);
        await payment.save();
        if (repaymentMode === 'FULL_PAYOFF') {
          await this.loans
            .updateOne(
              { id: loan.id, status: { $in: ['ACTIVE', 'OVERDUE'] } },
              {
                $set: {
                  status: 'COMPLETED',
                  outstandingPrincipal: toDecimal128(0),
                },
              },
            )
            .exec();
        }
        await this.servicing.syncLoanServicing(loan.id);
        return payment;
      }
      payment.status = 'PROCESSING';
      payment.allocationStatus = 'RECONCILIATION_REQUIRED';
      await payment.save();
      throw new AppException(
        ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
      );
    }
    if (!reconciled.available) {
      payment.status = 'PROCESSING';
      payment.allocationStatus = 'RECONCILIATION_REQUIRED';
      await payment.save();
      throw new AppException(
        ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
      );
    }

    if (
      repaymentMode === 'FULL_PAYOFF' &&
      payment.providerSubmissionStartedAt
    ) {
      payment.status = 'PROCESSING';
      payment.allocationStatus = 'RECONCILIATION_REQUIRED';
      await payment.save();
      throw new AppException(
        ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
      );
    }
    const compensated = await this.compensateBorrowerRepayment(
      loan.id,
      borrowerId,
      source.id,
      settlementAccountId,
      amount,
      idempotencyKey,
      loan.currency ?? source.currency ?? 'VND',
    );
    if (!compensated) {
      payment.status = 'PROCESSING';
      payment.allocationStatus = 'RECONCILIATION_REQUIRED';
      await payment.save();
      throw new AppException(
        ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
      );
    }
    payment.status = 'FAILED';
    if (repaymentMode === 'FULL_PAYOFF') payment.repaymentRefunded = true;
    payment.allocationStatus = 'FAILED';
    await payment.save();
    throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
      message: 'Repayment transaction failed in core banking',
    });
  }

  private scopedRepaymentIdempotencyKey(
    borrowerId: string,
    loanId: string,
    amount: number,
    clientIdempotencyKey: string,
    repaymentMode: 'INSTALLMENT' | 'FULL_PAYOFF' = 'INSTALLMENT',
  ): string {
    return `repay:${crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          amount,
          borrowerId,
          clientIdempotencyKey,
          loanId,
          type: repaymentMode === 'FULL_PAYOFF' ? 'FORECLOSURE' : 'REPAYMENT',
        }),
      )
      .digest('hex')}`;
  }

  private assertRepaymentIdempotency(
    payment: Payment,
    borrowerId: string,
    loanId: string,
    amount: number,
    installmentNumber?: number,
    repaymentMode: 'INSTALLMENT' | 'FULL_PAYOFF' = 'INSTALLMENT',
  ) {
    const paymentAmount = decimalToSafeNumber(payment.amount);
    if (
      payment.userId !== borrowerId ||
      payment.loanId !== loanId ||
      payment.type !== 'REPAYMENT' ||
      paymentAmount !== amount ||
      (payment.repaymentMode ?? 'INSTALLMENT') !== repaymentMode ||
      (installmentNumber != null &&
        payment.installmentNumber != null &&
        payment.installmentNumber !== installmentNumber)
    ) {
      throw new AppException(ErrorCode.IDEMPOTENCY_CONFLICT);
    }
  }

  private async compensateBorrowerRepayment(
    loanId: string,
    borrowerId: string,
    borrowerSavingsAccountId: string,
    settlementAccountId: string,
    amount: number,
    idempotencyKey: string,
    currency: string,
  ): Promise<boolean> {
    if (!this.financialMovements) return false;
    const movementKey = `borrower-repayment-refund:${loanId}:${idempotencyKey}`;
    await this.financialMovements.createPending({
      amount,
      currency,
      fromSavingsAccountId: settlementAccountId,
      fromUserId: null,
      idempotencyKey: movementKey,
      loanId,
      toSavingsAccountId: borrowerSavingsAccountId,
      toUserId: borrowerId,
      type: 'BORROWER_REPAYMENT',
    });
    const transfer = await this.financialMovements.execute(movementKey);
    return transfer.completed;
  }
}
