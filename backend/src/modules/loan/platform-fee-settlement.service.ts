import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { decimalToSafeNumber, toDecimal128 } from '@common/utils/decimal.util';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { FineractService } from '@modules/fineract/fineract.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { Loan } from './schemas/loan.schema';
import { PlatformFeeTransaction } from './schemas/platform-fee-transaction.schema';

@Injectable()
export class PlatformFeeSettlementService {
  constructor(
    @InjectModel(PlatformFeeTransaction.name)
    private readonly transactions: Model<PlatformFeeTransaction>,
    private readonly fineract: FineractService,
    private readonly movements: FinancialMovementService,
  ) {}

  async settle(
    loan: Loan,
    borrowerSavingsAccountId: string,
    providerReferencePrefix?: string,
  ): Promise<void> {
    if (loan.status !== 'FUNDED')
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    const gross = decimalToSafeNumber(loan.amount);
    const fee = decimalToSafeNumber(loan.acceptedPlatformFee);
    const net = gross - fee;
    const platformAccountId =
      this.fineract.getPlatformRevenueSavingsAccountId();
    const platformKey = `PLATFORM_FEE:${loan.id}`;
    const borrowerKey = `DISBURSEMENT:${loan.id}:BORROWER`;
    let ledger = await this.transactions
      .findOne({ loanId: String(loan.id) })
      .exec();
    if (ledger?.status === 'POSTED') return;

    if (!ledger) {
      try {
        ledger = await this.transactions.create({
          borrowerId: loan.borrowerId,
          borrowerMovementIdempotencyKey: borrowerKey,
          externalTransactionId: null,
          feeAmount: toDecimal128(fee),
          fineractChargeId: this.fineract.getPlatformFeeChargeId() ?? null,
          fineractLoanId: loan.fineractLoanId ?? null,
          grossPrincipal: toDecimal128(gross),
          idempotencyKey: platformKey,
          lastFailureCode: null,
          loanId: String(loan.id),
          netDisbursement: toDecimal128(net),
          platformAccountId,
          postedAt: null,
          status: 'PENDING',
        });
      } catch (error: any) {
        if (error?.code !== 11000) throw error;
        ledger = await this.transactions
          .findOne({ loanId: String(loan.id) })
          .exec();
      }
    }
    if (!ledger) throw new AppException(ErrorCode.FINANCIAL_TRANSFER_FAILED);
    if (
      decimalToSafeNumber(ledger.grossPrincipal) !== gross ||
      decimalToSafeNumber(ledger.feeAmount) !== fee ||
      decimalToSafeNumber(ledger.netDisbursement) !== net
    ) {
      await this.markReconciliation(
        loan,
        platformKey,
        ErrorCode.FUNDING_INTEGRITY_FAILED,
      );
      throw new AppException(
        ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
      );
    }

    try {
      await this.movements.createPending({
        amount: net,
        currency: loan.currency ?? 'VND',
        fromSavingsAccountId: this.fineract.getSettlementSavingsAccountId(),
        idempotencyKey: borrowerKey,
        loanId: String(loan.id),
        providerExternalReference: providerReferencePrefix
          ? `${providerReferencePrefix}:BORROWER`
          : undefined,
        toSavingsAccountId: borrowerSavingsAccountId,
        toUserId: loan.borrowerId,
        type: 'BORROWER_DISBURSEMENT',
      });
      const borrowerTransfer = await this.movements.execute(borrowerKey);
      if (!borrowerTransfer.completed)
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );

      if (fee > 0) {
        await this.movements.createPending({
          amount: fee,
          currency: loan.currency ?? 'VND',
          fromSavingsAccountId: this.fineract.getSettlementSavingsAccountId(),
          idempotencyKey: platformKey,
          loanId: String(loan.id),
          providerExternalReference: providerReferencePrefix
            ? `${providerReferencePrefix}:FEE`
            : undefined,
          toSavingsAccountId: platformAccountId,
          type: 'PLATFORM_FEE_COLLECTION',
        });
        const feeTransfer = await this.movements.execute(platformKey);
        if (!feeTransfer.completed)
          throw new AppException(
            ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
          );
        ledger.externalTransactionId =
          feeTransfer.movement.fineractTransactionId ?? null;
      }
      ledger.status = 'POSTED';
      ledger.postedAt = new Date();
      ledger.lastFailureCode = null;
      await ledger.save();
    } catch (error: unknown) {
      const borrowerMovement = await this.movements
        .get(borrowerKey)
        .catch(() => null);
      const feeMovement =
        fee > 0
          ? await this.movements.get(platformKey).catch(() => null)
          : null;
      const partialPosting =
        borrowerMovement?.status === 'COMPLETED' ||
        feeMovement?.status === 'COMPLETED';
      ledger.status = partialPosting ? 'RECONCILIATION_REQUIRED' : 'FAILED';
      ledger.lastFailureCode =
        error instanceof AppException
          ? error.code
          : ErrorCode.FINANCIAL_TRANSFER_FAILED;
      await ledger.save();
      if (partialPosting) {
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
      throw error instanceof AppException
        ? error
        : new AppException(ErrorCode.FINANCIAL_TRANSFER_FAILED);
    }
  }

  private async markReconciliation(loan: Loan, key: string, code: string) {
    await this.transactions
      .updateOne(
        { loanId: String(loan.id), idempotencyKey: key },
        { $set: { lastFailureCode: code, status: 'RECONCILIATION_REQUIRED' } },
      )
      .exec();
  }
}
