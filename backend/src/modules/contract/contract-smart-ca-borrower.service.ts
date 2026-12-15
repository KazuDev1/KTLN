import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import {
  SMART_CA_SIGNING_PROVIDER,
  type SmartCaSigningProvider,
} from '@integrations/integration.types';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { LoanService } from '@modules/loan/loan.service';
import { SmartCaAccountService } from '@modules/smart-ca/smart-ca-account.service';
import { SmartCaOAuthService } from '@modules/smart-ca/smart-ca-oauth.service';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { ContractApplicationService } from './contract-application.service';
import { ContractDocumentData } from './contract-document-data';
import { SMART_CA_MAX_PDF_BYTES } from './contract-document-utils';
import { ContractSignatureService } from './contract-signature.service';
import { ContractSmartCaEvidenceService } from './contract-smart-ca-evidence.service';
import { ContractSmartCaPollService } from './contract-smart-ca-poll.service';
import { sha256ContractPdf } from './loan-application-contract-pdf';
import { SmartCaSigningTransaction } from './schemas/smart-ca-signing-transaction.schema';
@Injectable()
export class ContractSmartCaBorrowerService {
  constructor(
    private readonly documentData: ContractDocumentData,
    private readonly contractApplication: ContractApplicationService,
    @InjectModel(SmartCaSigningTransaction.name)
    private readonly smartCaTransactions: Model<SmartCaSigningTransaction>,
    private readonly contractSmartCaEvidence: ContractSmartCaEvidenceService,
    private readonly storage: ObjectStorageService,
    @Inject(SMART_CA_SIGNING_PROVIDER)
    private readonly smartCaProvider: SmartCaSigningProvider,
    private readonly smartCaAccount: SmartCaAccountService,
    private readonly smartCaOAuth: SmartCaOAuthService,
    private readonly config: ConfigService,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    @InjectModel(EkycProfile.name)
    private readonly ekycProfiles: Model<EkycProfile>,
    private readonly contractSmartCaPoll: ContractSmartCaPollService,
    private readonly contractSignature: ContractSignatureService,
    private readonly loanService: LoanService,
  ) {}

  async createSmartCaSigningTransaction(
    userId: string,
    loanId: string,
    contractId?: string,
    credentialId?: string,
  ) {
    const loan = await this.documentData.findOwnedLoan(userId, loanId);
    if (
      loan.status !== 'APPLICATION' ||
      !['DRAFT', 'SIGNATURE', 'RECEIVED'].includes(loan.applicationStep ?? '')
    )
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
    if (contractId && loan.currentApplicationContractId !== contractId) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
    }
    const contract =
      await this.contractApplication.findCurrentApplicationContract(loan);
    if (contract.status === 'ACTIVE') {
      throw new AppException(ErrorCode.CONTRACT_ALREADY_SIGNED);
    }
    if (contract.status !== 'PENDING') {
      throw new AppException(ErrorCode.CONTRACT_NOT_SIGNABLE);
    }
    const existing = await this.smartCaTransactions
      .findOne({
        borrowerId: userId,
        contractHash: contract.documentHash,
        contractId: contract.id,
        contractVersion: contract.version,
        loanId: loan.id,
        status: { $in: ['CREATED', 'PENDING_USER_CONFIRMATION'] },
      })
      .sort({ createdAt: -1 })
      .exec();
    if (existing && existing.expiresAt > new Date()) {
      return this.contractSmartCaEvidence.toSmartCaTransactionResponse(
        existing,
      );
    }

    if (
      !contract.documentObjectKey ||
      contract.documentMimeType !== 'application/pdf'
    ) {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
    const stored = await this.storage.readLoanContractObject(
      contract.documentObjectKey,
    );
    const pdf = Buffer.from(stored.body);
    if (!pdf.length || pdf.length > SMART_CA_MAX_PDF_BYTES) {
      throw new AppException(ErrorCode.SMART_CA_REQUEST_INVALID);
    }
    if (sha256ContractPdf(pdf) !== contract.documentHash) {
      throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
    }

    const isMock = this.smartCaProvider.name === 'VNPT_SMART_CA_MOCK';
    const selectedCredential = isMock
      ? null
      : await this.smartCaAccount.selectCredential(userId, credentialId);
    const accessToken = isMock
      ? undefined
      : await this.smartCaOAuth.getAccessToken(userId);
    const refTranId = `loan-${randomUUID()}`;
    const configuredTimeout = Number(
      this.config.get('integrations.smartCaTransactionTimeoutMs'),
    );
    const reservationExpiresAt = new Date(
      Date.now() +
        (Number.isFinite(configuredTimeout) && configuredTimeout > 0
          ? configuredTimeout
          : 300_000),
    );
    let reservation: SmartCaSigningTransaction;
    try {
      reservation = await this.smartCaTransactions.create({
        action: 'LOAN_APPLICATION_SIGN',
        borrowerId: userId,
        certificateEnvironment: this.smartCaProvider.environment,
        contractHash: contract.documentHash,
        contractId: contract.id,
        contractVersion: contract.version,
        environment: this.smartCaProvider.environment,
        expiresAt: reservationExpiresAt,
        loanId: loan.id,
        provider: this.smartCaProvider.name,
        refTranId,
        status: 'CREATED',
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        const concurrent = await this.smartCaTransactions
          .findOne({
            borrowerId: userId,
            contractId: contract.id,
            contractVersion: contract.version,
            loanId: loan.id,
            status: { $in: ['CREATED', 'PENDING_USER_CONFIRMATION'] },
          })
          .sort({ createdAt: -1 })
          .exec();
        if (concurrent)
          return this.contractSmartCaEvidence.toSmartCaTransactionResponse(
            concurrent,
          );
      }
      throw error;
    }

    let providerTransaction;
    try {
      providerTransaction = await this.smartCaProvider.createSigningTransaction(
        {
          action: 'LOAN_APPLICATION_SIGN',
          accessToken,
          borrowerId: userId,
          contractHash: contract.documentHash,
          contractId: contract.id,
          contractVersion: contract.version,
          credentialId: selectedCredential?.credentialId,
          description: `Ký hợp đồng đề nghị vay phiên bản ${contract.version}`,
          documents: [
            {
              dataBase64: pdf.toString('base64'),
              name: `loan-application-contract-v${contract.version}.pdf`,
            },
          ],
          loanId: loan.id,
          notifyUrl: this.config.get<string>('integrations.smartCaNotifyUrl'),
          refTranId,
        },
      );
    } catch (error) {
      await this.smartCaTransactions
        .updateOne(
          { id: reservation.id, status: 'CREATED' },
          {
            $set: {
              completedAt: new Date(),
              failureCode: 'PROVIDER_CREATE_FAILED',
              status: 'FAILED',
            },
          },
        )
        .exec();
      await this.auditLogs.create({
        action: 'SMART_CA_TRANSACTION_FAILED',
        actorUserId: userId,
        correlationId: loan.id,
        metadata: { failureCode: 'PROVIDER_CREATE_FAILED' },
        result: 'FAILURE',
        targetId: reservation.id,
        targetType: 'SMART_CA_TRANSACTION',
      });
      throw error;
    }
    const transaction = await this.smartCaTransactions
      .findOneAndUpdate(
        { id: reservation.id, status: 'CREATED' },
        {
          $set: {
            certificateEnvironment: providerTransaction.certificateEnvironment,
            certificateIssuer: providerTransaction.certificateIssuer ?? null,
            certificateSerial: providerTransaction.certificateSerial ?? null,
            certificateStatus: providerTransaction.certificateStatus ?? null,
            certificateSubject: providerTransaction.certificateSubject ?? null,
            credentialId:
              providerTransaction.credentialId ??
              selectedCredential?.credentialId ??
              null,
            environment: providerTransaction.environment,
            expiresAt: providerTransaction.expiresAt,
            provider: providerTransaction.provider,
            providerStatus: providerTransaction.providerStatus ?? null,
            providerStatusDescription:
              providerTransaction.providerStatusDescription ?? null,
            providerTransactionId: providerTransaction.providerTransactionId,
            signatureValueReference:
              providerTransaction.signatureValueReference ?? null,
            signedAt: providerTransaction.signedAt ?? null,
            status: providerTransaction.status,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!transaction) {
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_FAILED);
    }
    await this.auditLogs.create({
      action: 'SMART_CA_TRANSACTION_CREATED',
      actorUserId: userId,
      result: 'SUCCESS',
      targetId: contract.id,
      targetType: 'CONTRACT',
      correlationId: loan.id,
      metadata: {
        providerTransactionId: transaction.providerTransactionId,
        contractHash: contract.documentHash,
        loanId: loan.id,
        version: contract.version,
      },
    });
    return this.contractSmartCaEvidence.toSmartCaTransactionResponse(
      transaction,
    );
  }

  async checkSmartCaCertificate(
    userId: string,
    loanId: string,
    citizenId: string,
  ) {
    await this.documentData.findOwnedLoan(userId, loanId);
    const profile = await this.ekycProfiles
      .findOne({ userId, status: 'APPROVED' })
      .select('+citizenIdHash')
      .exec();
    if (
      !profile?.citizenIdHash ||
      createHash('sha256').update(citizenId).digest('hex') !==
        profile.citizenIdHash
    ) {
      throw new AppException(ErrorCode.EKYC_NOT_APPROVED);
    }
    if (!this.smartCaProvider.checkCertificate) {
      throw new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE);
    }
    return this.smartCaProvider.checkCertificate(citizenId, randomUUID());
  }

  async getSmartCaSigningTransaction(
    userId: string,
    loanId: string,
    transactionId: string,
  ) {
    const loan = await this.documentData.findOwnedLoan(userId, loanId);
    const contract =
      await this.contractApplication.findCurrentApplicationContract(loan);
    const transaction =
      await this.contractSmartCaEvidence.findOwnedSmartCaTransaction(
        userId,
        loanId,
        transactionId,
      );
    this.contractSmartCaEvidence.assertSmartCaContractBinding(
      transaction,
      loan,
      contract,
    );
    await this.contractSmartCaEvidence.expireSmartCaTransaction(transaction);
    const reconciled =
      await this.contractSmartCaPoll.pollSmartCaTransaction(transaction);
    await this.contractSmartCaPoll.verifyStoredSmartCaDocument(reconciled);
    return this.contractSmartCaEvidence.toSmartCaTransactionResponse(
      reconciled,
    );
  }

  async getCurrentSmartCaSigningTransaction(userId: string, loanId: string) {
    const loan = await this.documentData.findOwnedLoan(userId, loanId);
    const contract =
      await this.contractApplication.findCurrentApplicationContract(loan);
    const transaction = await this.smartCaTransactions
      .findOne({
        borrowerId: userId,
        contractHash: contract.documentHash,
        contractId: contract.id,
        contractVersion: contract.version,
        loanId: loan.id,
        status: {
          $in: ['CREATED', 'PENDING_USER_CONFIRMATION', 'SIGNED'],
        },
      })
      .sort({ createdAt: -1 })
      .exec();
    if (!transaction) return null;
    this.contractSmartCaEvidence.assertSmartCaContractBinding(
      transaction,
      loan,
      contract,
    );
    await this.contractSmartCaEvidence.expireSmartCaTransaction(transaction);
    const reconciled =
      await this.contractSmartCaPoll.pollSmartCaTransaction(transaction);
    await this.contractSmartCaPoll.verifyStoredSmartCaDocument(reconciled);
    return this.contractSmartCaEvidence.toSmartCaTransactionResponse(
      reconciled,
    );
  }

  async reconcileSmartCaTransaction(
    userId: string,
    loanId: string,
    transactionId: string,
  ) {
    return this.getSmartCaSigningTransaction(userId, loanId, transactionId);
  }

  async confirmSmartCaSigningTransaction(
    userId: string,
    loanId: string,
    transactionId: string,
  ) {
    if (
      this.config.get<string>('app.environment') === 'production' ||
      this.config.get<string>('integrations.smartCaEnvironment') ===
        'production' ||
      this.config.get<string>('integrations.smartCaProvider') !== 'mock'
    ) {
      throw new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE);
    }
    const loan = await this.documentData.findOwnedLoan(userId, loanId);
    if (
      loan.status !== 'APPLICATION' ||
      !['DRAFT', 'SIGNATURE', 'RECEIVED'].includes(loan.applicationStep ?? '')
    )
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
    const contract =
      await this.contractApplication.findCurrentApplicationContract(loan);
    const transaction =
      await this.contractSmartCaEvidence.findOwnedSmartCaTransaction(
        userId,
        loanId,
        transactionId,
      );
    this.contractSmartCaEvidence.assertSmartCaContractBinding(
      transaction,
      loan,
      contract,
    );
    await this.contractSmartCaEvidence.expireSmartCaTransaction(transaction);
    if (transaction.status === 'SIGNED') {
      const committed = await this.contractSignature.persistSmartCaSignature(
        userId,
        loan,
        contract,
        transaction,
      );
      await this.auditLogs.create({
        action: committed.activated
          ? 'LOAN_APPLICATION_SMART_CA_RECONCILED'
          : 'LOAN_APPLICATION_SMART_CA_PROJECTION_RECONCILED',
        actorUserId: userId,
        result: 'SUCCESS',
        targetId: committed.signed.id,
        targetType: 'CONTRACT',
        correlationId: loan.id,
        metadata: {
          contractHash: committed.signed.documentHash,
          providerTransactionId: transaction.providerTransactionId,
          version: committed.signed.version,
        },
      });
      await this.loanService.finalizeApplicationSubmissionAfterSignature(
        loan.id,
        userId,
        committed.transitioned,
      );
      return this.contractSmartCaEvidence.toSmartCaTransactionResponse(
        transaction,
      );
    }
    if (transaction.status === 'EXPIRED')
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_EXPIRED);
    if (transaction.status === 'CANCELLED')
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_CANCELLED);
    if (transaction.status !== 'PENDING_USER_CONFIRMATION') {
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_FAILED);
    }
    if (!transaction.providerTransactionId) {
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_FAILED);
    }

    const providerResult =
      await this.smartCaProvider.confirmSigningTransaction?.(
        transaction.providerTransactionId,
      );
    if (!providerResult)
      throw new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE);
    if (providerResult.status === 'EXPIRED') {
      transaction.status = 'EXPIRED';
      await this.smartCaTransactions
        .updateOne(
          { id: transaction.id, status: 'PENDING_USER_CONFIRMATION' },
          { $set: { status: 'EXPIRED' } },
        )
        .exec();
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_EXPIRED);
    }
    if (providerResult.status !== 'SIGNED') {
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_FAILED);
    }
    transaction.status = 'SIGNED';
    transaction.signedAt = providerResult.signedAt ?? new Date();
    transaction.signatureValueReference =
      providerResult.signatureValueReference ?? null;
    transaction.certificateEnvironment = providerResult.certificateEnvironment;
    transaction.certificateIssuer = providerResult.certificateIssuer ?? null;
    transaction.certificateSerial = providerResult.certificateSerial ?? null;
    transaction.certificateStatus = providerResult.certificateStatus ?? null;
    transaction.certificateSubject = providerResult.certificateSubject ?? null;
    await this.smartCaTransactions
      .updateOne(
        { id: transaction.id, status: 'PENDING_USER_CONFIRMATION' },
        {
          $set: {
            certificateEnvironment: transaction.certificateEnvironment,
            certificateIssuer: transaction.certificateIssuer,
            certificateSerial: transaction.certificateSerial,
            certificateStatus: transaction.certificateStatus,
            certificateSubject: transaction.certificateSubject,
            signatureValueReference: transaction.signatureValueReference,
            signedAt: transaction.signedAt,
            status: 'SIGNED',
          },
        },
      )
      .exec();

    const committed = await this.contractSignature.persistSmartCaSignature(
      userId,
      loan,
      contract,
      transaction,
    );
    await this.auditLogs.create({
      action: 'LOAN_APPLICATION_SMART_CA_SIGNED',
      actorUserId: userId,
      result: 'SUCCESS',
      targetId: committed.signed.id,
      targetType: 'CONTRACT',
      correlationId: loan.id,
      metadata: {
        providerTransactionId: transaction.providerTransactionId,
        contractHash: committed.signed.documentHash,
        version: committed.signed.version,
      },
    });
    await this.loanService.finalizeApplicationSubmissionAfterSignature(
      loan.id,
      userId,
      committed.transitioned,
    );
    return this.contractSmartCaEvidence.toSmartCaTransactionResponse(
      transaction,
    );
  }
}
