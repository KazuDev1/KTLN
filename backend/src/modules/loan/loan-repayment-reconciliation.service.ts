import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { decimalToSafeNumber, toDecimal128 } from '@common/utils/decimal.util';
import { FineractService } from '@modules/fineract/fineract.service';
import { Payment } from '@modules/payment/schemas/payment.schema';
import type { FineractLoanTransaction } from '@integrations/integration.types';

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

@Injectable()
export class LoanRepaymentReconciliationService {
  constructor(
    @Inject(FineractService)
    private readonly fineract: Pick<FineractService, 'listLoanTransactions'>,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
  ) {}

  transactionId(input: unknown): string | null {
    const transaction = asRecord(input);
    const changes = asRecord(transaction?.changes);
    const value =
      transaction?.id ??
      transaction?.transactionId ??
      transaction?.resourceId ??
      changes?.transactionId ??
      changes?.resourceId;
    return typeof value === 'string' || typeof value === 'number'
      ? String(value)
      : null;
  }

  async findRepaymentTransaction(
    loanId: string,
    externalId: string,
  ): Promise<{
    available: boolean;
    transaction: FineractLoanTransaction | null;
  }> {
    try {
      const transactions = await this.fineract.listLoanTransactions(loanId);
      const transaction = transactions
        .slice()
        .reverse()
        .find(
          (item) =>
            item.externalId === externalId ||
            this.transactionId(item) === externalId,
        );
      return { available: true, transaction: transaction ?? null };
    } catch {
      return { available: false, transaction: null };
    }
  }

  async resolveRepaymentTransaction(
    loanId: string,
    externalId: string,
    repaymentResult: unknown,
  ): Promise<{ available: boolean; transaction: unknown }> {
    const listed = await this.findRepaymentTransaction(loanId, externalId);
    if (listed.transaction) return listed;
    return { available: listed.available, transaction: repaymentResult };
  }

  private integerTransactionField(
    transaction: Record<string, unknown>,
    fields: string[],
  ): number | null {
    const sources = [transaction, asRecord(transaction.changes)];
    for (const source of sources) {
      for (const field of fields) {
        const raw = source?.[field];
        if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim()))
          continue;
        const value = Number(raw);
        if (Number.isSafeInteger(value) && value >= 0) return value;
      }
    }
    return null;
  }

  extractRepaymentBreakdown(input: unknown) {
    const transaction = asRecord(input);
    if (!transaction) return null;
    const principal = this.integerTransactionField(transaction, [
      'principalPortion',
      'principalPaid',
      'principalAmount',
    ]);
    let interest = this.integerTransactionField(transaction, [
      'interestPortion',
      'interestPaid',
      'interestAmount',
    ]);
    if (principal === null) return null;
    const fee =
      this.integerTransactionField(transaction, [
        'feeChargesPortion',
        'feeChargesPaid',
        'feeAmount',
      ]) ?? 0;
    const penalty =
      this.integerTransactionField(transaction, [
        'penaltyChargesPortion',
        'penaltyChargesPaid',
        'penaltyAmount',
      ]) ?? 0;
    const amount = this.integerTransactionField(transaction, [
      'amount',
      'transactionAmount',
    ]);
    // Fineract omits a zero interestPortion on principal-only repayments.
    // Infer zero only when the explicit amount reconciles with every other portion.
    if (interest === null && amount === principal + fee + penalty) interest = 0;
    if (
      amount === null ||
      !Number.isSafeInteger(amount) ||
      interest === null ||
      amount !== principal + interest + fee + penalty
    ) {
      return null;
    }
    return {
      amount,
      fee,
      interest,
      penalty,
      principal,
      transactionId: this.transactionId(transaction),
    };
  }

  async recoverRepaymentBreakdown(payment: Payment, fineractLoanId: string) {
    if (
      payment.principalAmount !== null &&
      payment.interestAmount !== null &&
      payment.fineractRepaymentTransactionId
    ) {
      return payment;
    }
    const externalId = payment.idempotencyKey ?? payment.externalReference;
    if (!externalId) return payment;
    const resolved = await this.resolveRepaymentTransaction(
      fineractLoanId,
      externalId,
      null,
    );
    const breakdown = this.extractRepaymentBreakdown(resolved.transaction);
    if (
      !breakdown ||
      (payment.repaymentMode === 'FULL_PAYOFF' &&
        breakdown.amount !==
          decimalToSafeNumber(payment.amount) -
            decimalToSafeNumber(payment.earlySettlementFeeAmount ?? 0))
    ) {
      payment.allocationStatus = 'RECONCILIATION_REQUIRED';
      await this.payments
        .updateOne(
          { id: payment.id },
          { $set: { allocationStatus: payment.allocationStatus } },
        )
        .exec();
      return payment;
    }
    payment.fineractRepaymentTransactionId = breakdown.transactionId;
    payment.principalAmount = toDecimal128(breakdown.principal, 0);
    payment.interestAmount = toDecimal128(breakdown.interest, 0);
    payment.feeAmount = toDecimal128(breakdown.fee, 0);
    payment.penaltyAmount = toDecimal128(breakdown.penalty, 0);
    payment.allocationStatus = 'PENDING';
    await this.payments
      .updateOne(
        { id: payment.id },
        {
          $set: {
            allocationStatus: payment.allocationStatus,
            fineractRepaymentTransactionId:
              payment.fineractRepaymentTransactionId,
            principalAmount: payment.principalAmount,
            interestAmount: payment.interestAmount,
            feeAmount: payment.feeAmount,
            penaltyAmount: payment.penaltyAmount,
          },
        },
      )
      .exec();
    return payment;
  }
}
