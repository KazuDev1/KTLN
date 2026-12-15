import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import {
  SMART_CA_SIGNING_PROVIDER,
  type SmartCaSigningProvider,
} from '@integrations/integration.types';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { SmartCaOAuthService } from '@modules/smart-ca/smart-ca-oauth.service';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'crypto';
import { Model } from 'mongoose';
import { SMART_CA_MAX_SIGNED_PDF_BYTES } from './contract-document-utils';
import { SmartCaSigningTransaction } from './schemas/smart-ca-signing-transaction.schema';
@Injectable()
export class ContractSmartCaPollService {
  private readonly smartCaPolls = new Map<
    string,
    Promise<SmartCaSigningTransaction>
  >();
  constructor(
    private readonly config: ConfigService,
    private readonly smartCaOAuth: SmartCaOAuthService,
    @Inject(SMART_CA_SIGNING_PROVIDER)
    private readonly smartCaProvider: SmartCaSigningProvider,
    @InjectModel(SmartCaSigningTransaction.name)
    private readonly smartCaTransactions: Model<SmartCaSigningTransaction>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly storage: ObjectStorageService,
  ) {}

  pollSmartCaTransaction(
    transaction: SmartCaSigningTransaction,
  ): Promise<SmartCaSigningTransaction> {
    if (
      transaction.provider !== 'VNPT_SMART_CA' ||
      !(
        transaction.status === 'PENDING_USER_CONFIRMATION' ||
        (transaction.status === 'SIGNED' &&
          transaction.reconciliationStatus === 'REQUIRED' &&
          !transaction.signedDocumentObjectKey)
      ) ||
      !transaction.providerTransactionId
    ) {
      return Promise.resolve(transaction);
    }
    const interval = Math.max(
      1_000,
      Number(this.config.get('integrations.smartCaPollingIntervalMs')) || 5_000,
    );
    if (
      transaction.lastPolledAt &&
      transaction.lastPolledAt.getTime() + interval > Date.now()
    ) {
      return Promise.resolve(transaction);
    }
    const active = this.smartCaPolls.get(transaction.id);
    if (active) return active;
    const operation = this.performSmartCaPoll(transaction).finally(() => {
      if (this.smartCaPolls.get(transaction.id) === operation) {
        this.smartCaPolls.delete(transaction.id);
      }
    });
    this.smartCaPolls.set(transaction.id, operation);
    return operation;
  }

  private async performSmartCaPoll(
    transaction: SmartCaSigningTransaction,
  ): Promise<SmartCaSigningTransaction> {
    const polledAt = new Date();
    const accessToken = await this.smartCaOAuth.getAccessToken(
      transaction.borrowerId,
    );
    let result;
    try {
      result = await this.smartCaProvider.getSigningTransaction(
        transaction.providerTransactionId!,
        accessToken,
      );
    } catch (error) {
      await this.smartCaTransactions
        .updateOne(
          {
            id: transaction.id,
            status: 'PENDING_USER_CONFIRMATION',
          },
          {
            $inc: { pollAttempts: 1 },
            $set: { lastPolledAt: polledAt },
          },
        )
        .exec();
      throw error;
    }
    if (result.providerTransactionId !== transaction.providerTransactionId) {
      throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
    }
    if (result.refTranId && result.refTranId !== transaction.refTranId) {
      throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
    }
    const evidence =
      result.status === 'SIGNED'
        ? await this.captureSmartCaSignedDocument(transaction, result)
        : null;
    const terminal = ['SIGNED', 'FAILED', 'CANCELLED', 'EXPIRED'].includes(
      result.status,
    );
    const updated = await this.smartCaTransactions
      .findOneAndUpdate(
        {
          id: transaction.id,
          providerTransactionId: transaction.providerTransactionId,
          refTranId: transaction.refTranId,
          status: transaction.status,
        },
        {
          $inc: { pollAttempts: 1 },
          $set: {
            certificateEnvironment: result.certificateEnvironment,
            certificateIssuer: result.certificateIssuer ?? null,
            certificateSerial: result.certificateSerial ?? null,
            certificateStatus: result.certificateStatus ?? null,
            certificateSubject: result.certificateSubject ?? null,
            completedAt: terminal ? polledAt : null,
            credentialId: result.credentialId ?? transaction.credentialId,
            lastPolledAt: polledAt,
            providerStatus: result.providerStatus ?? null,
            providerStatusDescription: result.providerStatusDescription ?? null,
            reconciliationRequiredAt:
              result.status === 'SIGNED' ? polledAt : null,
            reconciliationStatus: evidence?.stored
              ? 'REQUIRED'
              : result.status === 'SIGNED'
                ? 'REQUIRED'
                : 'NOT_REQUIRED',
            signedDocumentHash: evidence?.hash ?? null,
            signedDocumentObjectKey: evidence?.objectKey ?? null,
            signedDocumentSizeBytes: evidence?.sizeBytes ?? null,
            signedDocumentSource: evidence?.source ?? null,
            signedDocumentVerificationStatus: evidence?.structurallyValid
              ? 'STRUCTURALLY_VALID'
              : 'NOT_VERIFIED',
            failureCode: evidence?.failureCode ?? null,
            signatureValueReference: result.signatureValueReference ?? null,
            signedAt: result.signedAt ?? null,
            status: result.status,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) {
      return (
        (await this.smartCaTransactions
          .findOne({ id: transaction.id })
          .exec()) ?? transaction
      );
    }
    await this.auditLogs.create({
      action: 'SMART_CA_STATUS_RECONCILED',
      actorUserId: transaction.borrowerId,
      result: 'SUCCESS',
      targetId: transaction.id,
      targetType: 'SMART_CA_TRANSACTION',
      correlationId: transaction.loanId,
      metadata: {
        providerStatus: result.providerStatus ?? null,
        status: result.status,
      },
    });
    if (evidence?.stored) {
      const evidenceMetadata = {
        documentHash: evidence.hash,
        sizeBytes: evidence.sizeBytes,
        source: evidence.source,
        verificationStatus: 'STRUCTURALLY_VALID',
      };
      await this.auditLogs.create({
        action: 'SMART_CA_DOCUMENT_VERIFIED',
        actorUserId: transaction.borrowerId,
        correlationId: transaction.loanId,
        metadata: evidenceMetadata,
        result: 'SUCCESS',
        targetId: transaction.id,
        targetType: 'SMART_CA_TRANSACTION',
      });
      await this.auditLogs.create({
        action: 'SMART_CA_DOCUMENT_STORED',
        actorUserId: transaction.borrowerId,
        correlationId: transaction.loanId,
        metadata: evidenceMetadata,
        result: 'SUCCESS',
        targetId: transaction.id,
        targetType: 'SMART_CA_TRANSACTION',
      });
    }
    const terminalAction =
      result.status === 'EXPIRED'
        ? 'SMART_CA_TRANSACTION_EXPIRED'
        : result.status === 'CANCELLED'
          ? 'SMART_CA_TRANSACTION_REJECTED'
          : result.status === 'FAILED'
            ? 'SMART_CA_TRANSACTION_FAILED'
            : null;
    if (terminalAction) {
      await this.auditLogs.create({
        action: terminalAction,
        actorUserId: transaction.borrowerId,
        correlationId: transaction.loanId,
        metadata: {
          providerStatus: result.providerStatus ?? null,
          status: result.status,
        },
        result: 'FAILURE',
        targetId: transaction.id,
        targetType: 'SMART_CA_TRANSACTION',
      });
    }
    return updated;
  }

  private async captureSmartCaSignedDocument(
    transaction: SmartCaSigningTransaction,
    result: import('@integrations/integration.types').SmartCaSigningTransactionResult,
  ): Promise<{
    failureCode: string | null;
    hash: string | null;
    objectKey: string | null;
    sizeBytes: number | null;
    source: 'DATA_SIGNED' | 'URL' | 'DETACHED_SIGNATURE' | null;
    stored: boolean;
    structurallyValid: boolean;
  }> {
    if (!result.signedDocumentBase64) {
      return {
        failureCode: result.signedDocumentUrl
          ? 'SIGNED_DOCUMENT_URL_UNSUPPORTED'
          : result.signedDocumentSignaturePresent
            ? 'DETACHED_SIGNATURE_UNSUPPORTED'
            : 'SIGNED_DOCUMENT_MISSING',
        hash: null,
        objectKey: null,
        sizeBytes: null,
        source: result.signedDocumentUrl
          ? 'URL'
          : result.signedDocumentSignaturePresent
            ? 'DETACHED_SIGNATURE'
            : null,
        stored: false,
        structurallyValid: false,
      };
    }
    const normalized = result.signedDocumentBase64.replace(/\s/g, '');
    if (
      !normalized ||
      normalized.length >
        Math.ceil((SMART_CA_MAX_SIGNED_PDF_BYTES * 4) / 3) + 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)
    ) {
      throw new AppException(ErrorCode.SMART_CA_REQUEST_INVALID);
    }
    const pdf = Buffer.from(normalized, 'base64');
    if (!pdf.length || pdf.length > SMART_CA_MAX_SIGNED_PDF_BYTES) {
      throw new AppException(ErrorCode.SMART_CA_REQUEST_INVALID);
    }
    await this.assertStructurallySignedPdf(pdf);
    const hash = createHash('sha256').update(pdf).digest('hex');
    const objectKey = `loans/${transaction.loanId}/contracts/application/v${transaction.contractVersion}/smartca/${transaction.providerTransactionId}/${hash}.pdf`;
    await this.storage.uploadSmartCaSignedContract({
      body: pdf,
      contractId: transaction.contractId,
      documentHash: hash,
      loanId: transaction.loanId,
      objectKey,
      providerTransactionId: transaction.providerTransactionId!,
      version: transaction.contractVersion,
    });
    return {
      failureCode: null,
      hash,
      objectKey,
      sizeBytes: pdf.length,
      source: 'DATA_SIGNED',
      stored: true,
      structurallyValid: true,
    };
  }

  private async assertStructurallySignedPdf(pdf: Buffer): Promise<void> {
    if (!pdf.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
      throw new AppException(ErrorCode.SMART_CA_REQUEST_INVALID);
    }
    const serialized = pdf.toString('latin1');
    if (
      !serialized.includes('/ByteRange') ||
      !serialized.includes('/Contents') ||
      !serialized.includes('%%EOF')
    ) {
      throw new AppException(ErrorCode.SMART_CA_REQUEST_INVALID);
    }
    try {
      const { getDocument } = require('pdfjs-dist/legacy/build/pdf.js') as {
        getDocument: (input: Record<string, unknown>) => {
          promise: Promise<{ destroy: () => Promise<void>; numPages: number }>;
        };
      };
      const document = await getDocument({
        data: new Uint8Array(pdf),
        disableWorker: true,
      }).promise;
      if (document.numPages < 1) throw new Error('PDF has no pages');
      await document.destroy();
    } catch {
      throw new AppException(ErrorCode.SMART_CA_REQUEST_INVALID);
    }
  }

  async verifyStoredSmartCaDocument(
    transaction: SmartCaSigningTransaction,
  ): Promise<void> {
    if (
      !transaction.signedDocumentObjectKey ||
      !transaction.signedDocumentHash ||
      transaction.signedDocumentSizeBytes === null ||
      transaction.signedDocumentSizeBytes === undefined ||
      transaction.signedDocumentStorageVerifiedAt
    ) {
      return;
    }
    const stored = await this.storage.readLoanContractObject(
      transaction.signedDocumentObjectKey,
    );
    const body = Buffer.from(stored.body);
    const hash = createHash('sha256').update(body).digest('hex');
    if (
      stored.contentType !== 'application/pdf' ||
      body.length !== transaction.signedDocumentSizeBytes ||
      hash !== transaction.signedDocumentHash
    ) {
      await this.smartCaTransactions
        .updateOne(
          { id: transaction.id },
          {
            $set: {
              failureCode: 'SIGNED_DOCUMENT_STORAGE_MISMATCH',
              signedDocumentVerificationStatus: 'NOT_VERIFIED',
            },
          },
        )
        .exec();
      await this.auditLogs.create({
        action: 'SMART_CA_DOCUMENT_VERIFICATION_FAILED',
        actorUserId: transaction.borrowerId,
        correlationId: transaction.loanId,
        metadata: { failureCode: 'SIGNED_DOCUMENT_STORAGE_MISMATCH' },
        result: 'FAILURE',
        targetId: transaction.id,
        targetType: 'SMART_CA_TRANSACTION',
      });
      throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
    }
    const verifiedAt = new Date();
    await this.smartCaTransactions
      .updateOne(
        {
          id: transaction.id,
          signedDocumentHash: transaction.signedDocumentHash,
          signedDocumentStorageVerifiedAt: null,
        },
        { $set: { signedDocumentStorageVerifiedAt: verifiedAt } },
      )
      .exec();
    transaction.signedDocumentStorageVerifiedAt = verifiedAt;
  }
}
