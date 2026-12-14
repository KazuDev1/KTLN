import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Contract } from './schemas/contract.schema';
import { SmartCaSigningTransaction } from './schemas/smart-ca-signing-transaction.schema';
@Injectable()
export class ContractSmartCaEvidenceService {
  constructor(
    @InjectModel(SmartCaSigningTransaction.name)
    private readonly smartCaTransactions: Model<SmartCaSigningTransaction>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly config: ConfigService,
  ) {}

  async findOwnedSmartCaTransaction(
    userId: string,
    loanId: string,
    transactionId: string,
  ) {
    const transaction = await this.smartCaTransactions
      .findOne({
        borrowerId: userId,
        loanId,
        $or: [
          { id: transactionId },
          { refTranId: transactionId },
          { providerTransactionId: transactionId },
        ],
      })
      .exec();
    if (!transaction)
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_FOUND);
    return transaction;
  }

  assertSmartCaContractBinding(
    transaction: SmartCaSigningTransaction,
    loan: Loan,
    contract: Contract,
  ) {
    if (
      transaction.borrowerId !== loan.borrowerId ||
      transaction.loanId !== loan.id ||
      transaction.contractId !== contract.id ||
      transaction.contractVersion !== contract.version ||
      transaction.contractHash !== contract.documentHash ||
      transaction.action !== 'LOAN_APPLICATION_SIGN'
    ) {
      throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
    }
  }

  async expireSmartCaTransaction(transaction: SmartCaSigningTransaction) {
    if (
      transaction.status === 'PENDING_USER_CONFIRMATION' &&
      transaction.expiresAt <= new Date()
    ) {
      await this.smartCaTransactions
        .updateOne(
          { id: transaction.id, status: 'PENDING_USER_CONFIRMATION' },
          { $set: { status: 'EXPIRED' } },
        )
        .exec();
      transaction.status = 'EXPIRED';
      await this.auditLogs.create({
        action: 'SMART_CA_TRANSACTION_EXPIRED',
        actorUserId: transaction.borrowerId,
        correlationId: transaction.loanId,
        metadata: { expirationSource: 'LOCAL_BUSINESS_TIMEOUT' },
        result: 'FAILURE',
        targetId: transaction.id,
        targetType: 'SMART_CA_TRANSACTION',
      });
    }
  }

  assertSmartCaEvidencePolicy(transaction: SmartCaSigningTransaction): void {
    if (transaction.provider === 'VNPT_SMART_CA_MOCK') return;
    const production =
      this.config.get<string>('app.environment') === 'production' ||
      this.config.get<string>('integrations.smartCaEnvironment') ===
        'production';
    const evidenceComplete =
      transaction.providerStatus === 1 &&
      transaction.providerStatusDescription?.toUpperCase() === 'SUCCESS' &&
      transaction.certificateStatus === 'PROVIDER_ISSUED' &&
      transaction.signedDocumentSource === 'DATA_SIGNED' &&
      Boolean(transaction.signedDocumentObjectKey) &&
      Boolean(transaction.signedDocumentHash) &&
      Number(transaction.signedDocumentSizeBytes) > 0 &&
      Boolean(transaction.signedDocumentStorageVerifiedAt) &&
      !transaction.failureCode;
    const verificationAccepted = production
      ? transaction.signedDocumentVerificationStatus ===
        'CRYPTOGRAPHICALLY_VERIFIED'
      : ['STRUCTURALLY_VALID', 'CRYPTOGRAPHICALLY_VERIFIED'].includes(
          transaction.signedDocumentVerificationStatus,
        );
    if (!evidenceComplete || !verificationAccepted) {
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_SIGNED);
    }
  }

  toSmartCaTransactionResponse(transaction: SmartCaSigningTransaction) {
    const transactionId =
      transaction.id ||
      transaction.refTranId ||
      transaction.providerTransactionId;
    if (!transactionId) {
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_FAILED);
    }
    return {
      transactionId,
      providerTransactionId: transaction.providerTransactionId ?? null,
      provider: transaction.provider,
      environment: transaction.environment,
      status: transaction.status,
      reconciliationStatus: transaction.reconciliationStatus,
      refTranId: transaction.refTranId,
      credentialId: transaction.credentialId ?? null,
      providerStatus: transaction.providerStatus ?? null,
      providerStatusDescription: transaction.providerStatusDescription ?? null,
      signedDocumentEvidence: {
        failureCode: transaction.failureCode ?? null,
        hash: transaction.signedDocumentHash ?? null,
        sizeBytes: transaction.signedDocumentSizeBytes ?? null,
        source: transaction.signedDocumentSource ?? null,
        verificationStatus:
          transaction.signedDocumentVerificationStatus ?? 'NOT_VERIFIED',
        storageVerifiedAt: transaction.signedDocumentStorageVerifiedAt ?? null,
      },
      guidance:
        transaction.status === 'PENDING_USER_CONFIRMATION'
          ? 'Mở ứng dụng VNPT SmartCA hoặc thông báo SmartCA để xác nhận ký.'
          : null,
      contractId: transaction.contractId,
      contractVersion: transaction.contractVersion,
      contractHash: transaction.contractHash,
      expiresAt: transaction.expiresAt,
      signedAt: transaction.signedAt ?? null,
      certificateEnvironment: transaction.certificateEnvironment,
      certificateStatus: transaction.certificateStatus ?? null,
    };
  }
}
