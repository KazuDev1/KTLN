import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';
import { decimalToSafeNumber, toDecimal128 } from '@common/utils/decimal.util';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { FineractService } from '@modules/fineract/fineract.service';
import {
  FinancialMovement,
  FinancialMovementType,
} from './schemas/financial-movement.schema';

export type CreateFinancialMovementInput = {
  type: FinancialMovementType;
  investmentId?: string | null;
  loanId: string;
  fromUserId?: string | null;
  toUserId?: string | null;
  fromSavingsAccountId: string;
  toSavingsAccountId: string;
  amount: number;
  currency: string;
  idempotencyKey: string;
  providerExternalReference?: string;
};

type TransferResult = {
  movement: FinancialMovement;
  completed: boolean;
};

@Injectable()
export class FinancialMovementService {
  constructor(
    @InjectModel(FinancialMovement.name)
    private readonly movements: Model<FinancialMovement>,
    private readonly fineract: FineractService,
  ) {}

  async createPending(
    input: CreateFinancialMovementInput,
    session?: ClientSession,
  ): Promise<FinancialMovement> {
    const query = this.movements.findOne({
      idempotencyKey: input.idempotencyKey,
    });
    if (session) query.session(session);
    const existing = await query.exec();
    if (existing) return existing;

    const movement = new this.movements({
      amount: toDecimal128(input.amount),
      currency: input.currency,
      fromSavingsAccountId: input.fromSavingsAccountId,
      fromUserId: input.fromUserId ?? null,
      idempotencyKey: input.idempotencyKey,
      investmentId: input.investmentId ?? null,
      loanId: input.loanId,
      providerExternalReference:
        input.providerExternalReference ??
        `p2p-financial-movement:${input.idempotencyKey}`,
      status: 'PENDING',
      toSavingsAccountId: input.toSavingsAccountId,
      toUserId: input.toUserId ?? null,
      type: input.type,
    });
    try {
      await movement.save(session ? { session } : undefined);
      return movement;
    } catch (error: unknown) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const concurrent = await this.movements
        .findOne({ idempotencyKey: input.idempotencyKey })
        .exec();
      if (!concurrent) throw error;
      return concurrent;
    }
  }

  async execute(idempotencyKey: string): Promise<TransferResult> {
    let movement = await this.movements.findOne({ idempotencyKey }).exec();
    if (!movement) {
      throw new AppException(ErrorCode.FINANCIAL_MOVEMENT_NOT_FOUND);
    }
    if (movement.status === 'COMPLETED' || movement.status === 'REFUNDED') {
      return { completed: true, movement };
    }

    const staleThreshold = new Date(Date.now() - 60_000);
    const claimed = await this.movements
      .findOneAndUpdate(
        {
          idempotencyKey,
          $or: [
            { status: 'PENDING' },
            { status: 'FAILED' },
            { status: 'PROCESSING', lastAttemptAt: { $lt: staleThreshold } },
          ],
        },
        {
          $set: { lastAttemptAt: new Date(), status: 'PROCESSING' },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!claimed) {
      movement = await this.movements.findOne({ idempotencyKey }).exec();
      if (!movement) {
        throw new AppException(ErrorCode.FINANCIAL_MOVEMENT_NOT_FOUND);
      }
      if (movement.status === 'COMPLETED' || movement.status === 'REFUNDED') {
        return { completed: true, movement };
      }
      throw new AppException(
        ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
      );
    }
    movement = claimed;

    try {
      const providerExternalReference =
        movement.providerExternalReference ?? movement.idempotencyKey;
      if (!movement.providerExternalReference) {
        await this.movements
          .updateOne(
            { idempotencyKey: movement.idempotencyKey },
            { $set: { providerExternalReference } },
          )
          .exec();
      }
      const existingProviderTransfer = await this.fineract.findSavingsTransfer({
        amount: decimalToSafeNumber(movement.amount),
        externalReference: providerExternalReference,
        fromSavingsAccountId: movement.fromSavingsAccountId,
        toSavingsAccountId: movement.toSavingsAccountId,
      });
      const from = await this.fineract.getSavingsAccount(
        movement.fromSavingsAccountId,
      );
      const to = await this.fineract.getSavingsAccount(
        movement.toSavingsAccountId,
      );
      this.validateAccounts(
        movement,
        from,
        to,
        Boolean(existingProviderTransfer),
      );

      const providerResult =
        existingProviderTransfer ??
        (await this.fineract.transferSavingsFunds({
          amount: decimalToSafeNumber(movement.amount),
          externalReference: providerExternalReference,
          fromClientId: from!.clientId!,
          fromSavingsAccountId: movement.fromSavingsAccountId,
          toClientId: to!.clientId!,
          toSavingsAccountId: movement.toSavingsAccountId,
          transactionDate: this.today(),
        }));

      const completed = await this.movements
        .findOneAndUpdate(
          { idempotencyKey: movement.idempotencyKey, status: 'PROCESSING' },
          {
            $set: {
              completedAt: new Date(),
              errorCode: null,
              errorMessageSafe: null,
              fineractTransactionId: providerResult.transactionId ?? null,
              providerReference: providerResult.providerReference ?? null,
              status: 'COMPLETED',
            },
          },
          { returnDocument: 'after' },
        )
        .exec();
      if (!completed) {
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
      return { completed: true, movement: completed };
    } catch (error: unknown) {
      if (
        error instanceof AppException &&
        error.code === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION
      ) {
        throw error;
      }
      await this.movements.updateOne(
        { idempotencyKey: movement.idempotencyKey, status: 'PROCESSING' },
        {
          $set: {
            errorCode:
              error instanceof AppException
                ? error.code
                : ErrorCode.FINANCIAL_TRANSFER_FAILED,
            errorMessageSafe:
              error instanceof AppException
                ? error.code
                : 'Financial provider transfer failed',
            status: 'FAILED',
          },
        },
      );
      throw error instanceof AppException
        ? error
        : new AppException(ErrorCode.FINANCIAL_TRANSFER_FAILED);
    }
  }

  async get(idempotencyKey: string) {
    return this.movements.findOne({ idempotencyKey }).exec();
  }

  private validateAccounts(
    movement: FinancialMovement,
    from: Awaited<ReturnType<FineractService['getSavingsAccount']>>,
    to: Awaited<ReturnType<FineractService['getSavingsAccount']>>,
    providerTransferExists: boolean,
  ): void {
    if (!from || !to) {
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    }
    if (
      !providerTransferExists &&
      from.active !== true &&
      from.status?.toUpperCase() !== 'ACTIVE'
    ) {
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE);
    }
    if (
      !providerTransferExists &&
      to.active !== true &&
      to.status?.toUpperCase() !== 'ACTIVE'
    ) {
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE);
    }
    if (
      from.currencyCode &&
      to.currencyCode &&
      from.currencyCode !== to.currencyCode
    ) {
      throw new AppException(ErrorCode.INVALID_PAYMENT_SOURCE);
    }
    if (
      !providerTransferExists &&
      (from.availableBalance ?? 0) < decimalToSafeNumber(movement.amount)
    ) {
      throw new AppException(
        movement.type === 'BORROWER_REPAYMENT'
          ? ErrorCode.INSUFFICIENT_BALANCE
          : ErrorCode.INSUFFICIENT_FUNDS,
      );
    }
    if (from.id === to.id) {
      throw new AppException(ErrorCode.INVALID_PAYMENT_SOURCE);
    }
  }

  private today(): string {
    return new Date().toISOString().slice(0, 10);
  }
}
