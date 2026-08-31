import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';

import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import type {
  SmartCaSigningProvider,
  SmartCaSigningTransactionInput,
  SmartCaSigningTransactionResult,
} from './integration.types';

type StoredTransaction = SmartCaSigningTransactionResult & {
  input: SmartCaSigningTransactionInput;
};

/** Development-only SmartCA transaction simulator. It never creates a CA certificate. */
@Injectable()
export class MockSmartCaSigningProvider implements SmartCaSigningProvider {
  readonly environment = 'MOCK' as const;
  readonly name = 'VNPT_SMART_CA_MOCK' as const;
  private readonly transactions = new Map<string, StoredTransaction>();

  async createSigningTransaction(
    input: SmartCaSigningTransactionInput,
  ): Promise<SmartCaSigningTransactionResult> {
    const now = new Date();
    const transaction: StoredTransaction = {
      certificateEnvironment: 'MOCK',
      certificateIssuer: null,
      certificateSerial: null,
      certificateStatus: 'NOT_AVAILABLE_IN_MOCK',
      certificateSubject: null,
      environment: 'MOCK',
      expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
      input,
      provider: this.name,
      providerTransactionId: `mock-tran-${randomUUID()}`,
      signatureValueReference: null,
      signedAt: null,
      status: 'PENDING_USER_CONFIRMATION',
    };
    this.transactions.set(transaction.providerTransactionId, transaction);
    return this.publicResult(transaction);
  }

  async getSigningTransaction(
    providerTransactionId: string,
  ): Promise<SmartCaSigningTransactionResult> {
    const transaction = this.transactions.get(providerTransactionId);
    if (!transaction)
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_FOUND);
    this.expireIfNeeded(transaction);
    return this.publicResult(transaction);
  }

  async confirmSigningTransaction(
    providerTransactionId: string,
  ): Promise<SmartCaSigningTransactionResult> {
    const transaction = this.transactions.get(providerTransactionId);
    if (!transaction)
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_FOUND);
    this.expireIfNeeded(transaction);
    if (transaction.status === 'SIGNED') return this.publicResult(transaction);
    if (transaction.status === 'EXPIRED') {
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_EXPIRED);
    }
    if (transaction.status !== 'PENDING_USER_CONFIRMATION') {
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_FAILED);
    }
    transaction.status = 'SIGNED';
    transaction.signedAt = new Date();
    transaction.signatureValueReference = `mock-signature-${randomUUID()}`;
    return this.publicResult(transaction);
  }

  private expireIfNeeded(transaction: StoredTransaction) {
    if (
      transaction.status === 'PENDING_USER_CONFIRMATION' &&
      transaction.expiresAt.getTime() <= Date.now()
    ) {
      transaction.status = 'EXPIRED';
    }
  }

  private publicResult(
    transaction: StoredTransaction,
  ): SmartCaSigningTransactionResult {
    const { input: _input, ...result } = transaction;
    return { ...result };
  }
}
