import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { LoanService } from '@modules/loan/loan.service';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { ContractApplicationService } from './contract-application.service';
import { ContractDocumentData } from './contract-document-data';
import { type ApplicationContractResponse } from './contract-document-utils';
import { ContractSmartCaEvidenceService } from './contract-smart-ca-evidence.service';
import { SignLoanApplicationContractDto } from './dto/sign-loan-application-contract.dto';
import { Contract } from './schemas/contract.schema';
import { SmartCaSigningTransaction } from './schemas/smart-ca-signing-transaction.schema';
@Injectable()
export class ContractSignatureService {
  constructor(
    private readonly documentData: ContractDocumentData,
    private readonly contractApplication: ContractApplicationService,
    private readonly transactions: TransactionManagerService,
    private readonly loanService: LoanService,
    private readonly storage: ObjectStorageService,
    private readonly contractSmartCaEvidence: ContractSmartCaEvidenceService,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @InjectModel(SmartCaSigningTransaction.name)
    private readonly smartCaTransactions: Model<SmartCaSigningTransaction>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
  ) {}

  async signLoanApplicationContract(
    userId: string,
    loanId: string,
    contractId: string,
    consentAccepted: boolean,
    input?: SignLoanApplicationContractDto,
  ): Promise<ApplicationContractResponse> {
    if (!consentAccepted) {
      throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
    }
    const loan = await this.documentData.findOwnedLoan(userId, loanId);
    if (
      loan.contractFlowVersion === 2 ||
      loan.status !== 'APPLICATION' ||
      !['DRAFT', 'SIGNATURE', 'RECEIVED'].includes(loan.applicationStep ?? '')
    )
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
    if (loan.currentApplicationContractId !== contractId) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
    }
    const contract =
      await this.contractApplication.findCurrentApplicationContract(loan);
    if (contract.id !== contractId || contract.status === 'CANCELLED') {
      throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
    }
    if (contract.status === 'ACTIVE') {
      if (
        !contract.signedAt ||
        contract.signedContractHash !== contract.documentHash ||
        contract.signedContractVersion !== contract.version
      ) {
        throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
      }
      const projection = await this.transactions.runInTransaction(
        async (session) => {
          await this.contractApplication.projectApplicationContract(
            loan,
            contract,
            session,
          );
          return this.loanService.commitApplicationSubmissionAfterSignature(
            userId,
            loan.id,
            contract,
            session,
          );
        },
      );
      await this.loanService.finalizeApplicationSubmissionAfterSignature(
        loan.id,
        userId,
        projection.transitioned,
      );
      return this.contractApplication.toApplicationResponse(contract);
    }
    if (contract.status !== 'PENDING') {
      throw new AppException(ErrorCode.CONTRACT_NOT_SIGNABLE);
    }

    const signatureMethod = input?.signatureMethod;
    if (!signatureMethod) {
      throw new AppException(ErrorCode.SIGNATURE_METHOD_INVALID);
    }
    let signatureObjectKey: string | null = null;
    let signatureHash: string | null = null;
    let smartCaTransactionId: string | null = null;
    let smartCaProviderTransactionId: string | null = null;
    let selectedSmartCaTransaction: SmartCaSigningTransaction | null = null;
    let smartCaCertificateStatus:
      'NOT_AVAILABLE_IN_MOCK' | 'PROVIDER_ISSUED' | null = null;

    if (signatureMethod === 'HANDWRITTEN') {
      const signatureBody = this.decodeHandwrittenSignature(
        input?.signatureData,
      );
      signatureHash = createHash('sha256').update(signatureBody).digest('hex');
      const requestedSignatureObjectKey = `loans/${loan.id}/contracts/application/v${contract.version}/signatures/${randomUUID()}.png`;
      const storedSignature = await this.storage.uploadLoanContractSignature({
        body: signatureBody,
        contractId: contract.id,
        loanId: loan.id,
        objectKey: requestedSignatureObjectKey,
        signatureHash,
        version: contract.version,
      });
      signatureObjectKey = storedSignature.objectKey;
    } else if (signatureMethod === 'SMART_CA') {
      if (!input?.transactionId) {
        throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_FOUND);
      }
      const transaction =
        await this.contractSmartCaEvidence.findOwnedSmartCaTransaction(
          userId,
          loan.id,
          input.transactionId,
        );
      this.contractSmartCaEvidence.assertSmartCaContractBinding(
        transaction,
        loan,
        contract,
      );
      await this.contractSmartCaEvidence.expireSmartCaTransaction(transaction);
      if (transaction.status === 'EXPIRED')
        throw new AppException(ErrorCode.SMART_CA_TRANSACTION_EXPIRED);
      if (transaction.status !== 'SIGNED')
        throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_SIGNED);
      if (!transaction.providerTransactionId)
        throw new AppException(ErrorCode.SMART_CA_TRANSACTION_FAILED);
      this.contractSmartCaEvidence.assertSmartCaEvidencePolicy(transaction);
      selectedSmartCaTransaction = transaction;
      smartCaTransactionId = transaction.id;
      smartCaProviderTransactionId = transaction.providerTransactionId;
      smartCaCertificateStatus = transaction.certificateStatus;
    } else {
      throw new AppException(ErrorCode.SIGNATURE_METHOD_INVALID);
    }

    const signedAt = new Date();
    const committed = await this.transactions.runInTransaction(
      async (session) => {
        const signed = await this.contracts
          .findOneAndUpdate(
            {
              id: contract.id,
              loanId: loan.id,
              scope: 'APPLICATION',
              status: 'PENDING',
              userId,
            },
            {
              $set: {
                signatureHash,
                signatureMethod,
                signatureObjectKey,
                signedContractHash: contract.documentHash,
                signedContractVersion: contract.version,
                signedAt,
                signedByUserId: userId,
                smartCaCertificateStatus,
                smartCaProviderTransactionId,
                smartCaTransactionId,
                status: 'ACTIVE',
              },
            },
            { returnDocument: 'after', session },
          )
          .exec();
        if (!signed) return null;
        if (selectedSmartCaTransaction) {
          await this.smartCaTransactions
            .updateOne(
              {
                id: selectedSmartCaTransaction.id,
                reconciliationStatus: { $ne: 'COMPLETED' },
                status: 'SIGNED',
              },
              {
                $set: {
                  completedAt:
                    selectedSmartCaTransaction.completedAt ?? signedAt,
                  reconciliationStatus: 'COMPLETED',
                },
              },
              { session },
            )
            .exec();
          selectedSmartCaTransaction.reconciliationStatus = 'COMPLETED';
        }
        await this.contractApplication.projectApplicationContract(
          loan,
          signed,
          session,
        );
        const projection =
          await this.loanService.commitApplicationSubmissionAfterSignature(
            userId,
            loan.id,
            signed,
            session,
          );
        return { signed, transitioned: projection.transitioned };
      },
    );
    if (!committed) {
      const refreshed =
        await this.contractApplication.findCurrentApplicationContract(loan);
      if (refreshed.status !== 'ACTIVE') {
        throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
      }
      const projection = await this.transactions.runInTransaction(
        async (session) => {
          await this.contractApplication.projectApplicationContract(
            loan,
            refreshed,
            session,
          );
          return this.loanService.commitApplicationSubmissionAfterSignature(
            userId,
            loan.id,
            refreshed,
            session,
          );
        },
      );
      await this.loanService.finalizeApplicationSubmissionAfterSignature(
        loan.id,
        userId,
        projection.transitioned,
      );
      return this.contractApplication.toApplicationResponse(refreshed);
    }

    const { signed, transitioned } = committed;
    if (selectedSmartCaTransaction) {
      await this.auditLogs.create({
        action: 'SMART_CA_CONTRACT_ACTIVATED',
        actorUserId: userId,
        correlationId: loan.id,
        metadata: {
          contractHash: signed.documentHash,
          providerTransactionId:
            selectedSmartCaTransaction.providerTransactionId,
          transactionId: selectedSmartCaTransaction.id,
          verificationStatus:
            selectedSmartCaTransaction.signedDocumentVerificationStatus,
          version: signed.version,
        },
        result: 'SUCCESS',
        targetId: signed.id,
        targetType: 'CONTRACT',
      });
    }
    await this.auditLogs.create({
      action: 'LOAN_APPLICATION_CONSENT_SIGNED',
      actorUserId: userId,
      result: 'SUCCESS',
      targetId: signed.id,
      targetType: 'CONTRACT',
      correlationId: loan.id,
      metadata: {
        contractHash: signed.documentHash,
        loanId: loan.id,
        method: signed.signatureMethod,
        signatureHash: signed.signatureHash,
        smartCaProviderTransactionId: signed.smartCaProviderTransactionId,
        version: signed.version,
      },
    });
    await this.loanService.finalizeApplicationSubmissionAfterSignature(
      loan.id,
      userId,
      transitioned,
    );
    return this.contractApplication.toApplicationResponse(signed);
  }

  /**
   * Stores one investor's handwritten signature in the private contract
   * bucket. The returned values are safe evidence references; the PNG/base64
   * never enters Mongo or the API response.
   */
  async storeInvestorSignature(
    loanId: string,
    investmentId: string,
    signatureData: string | undefined,
  ): Promise<{ signatureHash: string; signatureObjectKey: string }> {
    const signatureBody = this.decodeHandwrittenSignature(signatureData);
    const signatureHash = createHash('sha256')
      .update(signatureBody)
      .digest('hex');
    const objectKey = `loans/${loanId}/contracts/investments/${investmentId}/signatures/${randomUUID()}.png`;
    const stored = await this.storage.uploadLoanContractSignature({
      body: signatureBody,
      contractId: investmentId,
      loanId,
      objectKey,
      signatureHash,
      version: 1,
    });
    return { signatureHash, signatureObjectKey: stored.objectKey };
  }

  async deleteStoredSignature(objectKey: string | null | undefined) {
    if (!objectKey) return;
    await this.storage
      .deleteLoanContractSignature(objectKey)
      .catch(() => undefined);
  }

  decodeHandwrittenSignature(signatureData: string | undefined): Buffer {
    if (!signatureData)
      throw new AppException(ErrorCode.SIGNATURE_UPLOAD_FAILED);
    const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(
      signatureData,
    );
    if (!match) throw new AppException(ErrorCode.SIGNATURE_UPLOAD_FAILED);
    const body = Buffer.from(match[1], 'base64');
    if (!body.length || body.length > 2 * 1024 * 1024) {
      throw new AppException(ErrorCode.SIGNATURE_UPLOAD_FAILED);
    }
    return body;
  }

  /**
   * Persists a SmartCA result and the borrower-facing loan projection in one
   * transaction. The provider call has already succeeded before this method
   * is reached, so a retry can safely repair either half of the projection.
   */
  async persistSmartCaSignature(
    userId: string,
    loan: Loan,
    contract: Contract,
    transaction: SmartCaSigningTransaction,
  ) {
    return this.transactions.runInTransaction(async (session) => {
      let signed = contract;
      let activated = false;
      if (
        contract.status === 'ACTIVE' &&
        (!contract.signedAt ||
          contract.signedContractHash !== contract.documentHash ||
          contract.signedContractVersion !== contract.version)
      ) {
        throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
      }
      if (contract.status !== 'ACTIVE') {
        const signedAt = transaction.signedAt ?? new Date();
        const reconciled = await this.contracts
          .findOneAndUpdate(
            {
              id: contract.id,
              loanId: loan.id,
              scope: 'APPLICATION',
              status: 'PENDING',
              userId,
              documentHash: transaction.contractHash,
              version: transaction.contractVersion,
            },
            {
              $set: {
                signatureMethod: 'SMART_CA',
                signedContractHash: transaction.contractHash,
                signedContractVersion: transaction.contractVersion,
                signedAt,
                signedByUserId: userId,
                smartCaCertificateStatus: transaction.certificateStatus,
                smartCaProviderTransactionId: transaction.providerTransactionId,
                smartCaTransactionId: transaction.id,
                status: 'ACTIVE',
              },
            },
            { returnDocument: 'after', session },
          )
          .exec();
        if (reconciled) {
          signed = reconciled;
          activated = true;
        } else {
          const currentQuery: any = this.contracts.findOne({
            id: contract.id,
            loanId: loan.id,
            scope: 'APPLICATION',
            status: 'ACTIVE',
          });
          if (typeof currentQuery?.session === 'function') {
            currentQuery.session(session);
          }
          const current =
            typeof currentQuery?.exec === 'function'
              ? await currentQuery.exec()
              : currentQuery;
          if (!current || current.status !== 'ACTIVE') {
            throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
          }
          signed = current;
        }
      }
      await this.contractApplication.projectApplicationContract(
        loan,
        signed,
        session,
      );
      const projection =
        await this.loanService.commitApplicationSubmissionAfterSignature(
          userId,
          loan.id,
          signed,
          session,
        );
      return { signed, transitioned: projection.transitioned, activated };
    });
  }
}
