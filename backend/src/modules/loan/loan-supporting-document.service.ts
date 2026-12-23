import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomUUID } from 'crypto';
import { Model } from 'mongoose';

import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { BlockchainService } from '@modules/blockchain/blockchain.service';

import { Loan } from './schemas/loan.schema';
import {
  LoanSupportingDocument,
  type LoanSupportingDocumentStatus,
} from './schemas/loan-supporting-document.schema';

const DOCUMENT_TYPE = 'PURPOSE_SUPPORTING_DOCUMENT' as const;
const DOCUMENT_STATUS = 'UPLOADED' as const;
const ALLOWED_TYPES = new Map([
  ['application/pdf', 'pdf'],
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

function normalizeMimeType(mimeType: string | undefined): string {
  const normalized =
    String(mimeType ?? '')
      .trim()
      .toLowerCase()
      .split(';')[0] ?? '';
  return normalized === 'image/jpg' ? 'image/jpeg' : normalized;
}

function detectMimeTypeFromMagicBytes(buffer: Buffer): string | null {
  if (
    buffer.length >= 5 &&
    buffer.subarray(0, 5).toString('ascii') === '%PDF-'
  ) {
    return 'application/pdf';
  }
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export interface LoanSupportingDocumentView {
  id: string;
  loanId: string;
  borrowerId: string;
  documentType: typeof DOCUMENT_TYPE;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  status: LoanSupportingDocumentStatus;
  uploadedAt: Date | null;
  deletedAt: Date | null;
  viewUrl: string | null;
}

@Injectable()
export class LoanSupportingDocumentService {
  private readonly logger = new Logger(LoanSupportingDocumentService.name);
  private readonly maxFiles: number;
  private readonly maxSizeBytes: number;
  private readonly bucket: string;

  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(LoanSupportingDocument.name)
    private readonly documents: Model<LoanSupportingDocument>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly storage: ObjectStorageService,
    private readonly config: ConfigService,
    @Optional() private readonly blockchain?: BlockchainService,
  ) {
    this.maxFiles =
      this.config.get<number>('storage.maxSupportingDocuments') ?? 5;
    this.maxSizeBytes =
      this.config.get<number>('storage.maxSupportingDocumentSizeBytes') ??
      10 * 1024 * 1024;
    this.bucket =
      this.config.get<string>('storage.supportingDocumentBucket') ??
      'loan-document-private';
  }

  async uploadBase64(
    loanId: string,
    borrowerId: string,
    input: { fileName: string; mimeType: string; contentBase64: string },
  ): Promise<LoanSupportingDocumentView> {
    const stripped = String(input.contentBase64 ?? '')
      .trim()
      .replace(/^data:[^;]+;base64,/, '');
    const buffer = stripped ? Buffer.from(stripped, 'base64') : Buffer.alloc(0);
    if (!buffer.length) {
      this.logUploadEvent(
        loanId,
        'none',
        'validation',
        'failure',
        'EMPTY_BASE64',
      );
      throw new AppException(ErrorCode.LOAN_SUPPORTING_DOCUMENT_INVALID_TYPE);
    }
    const pseudoFile = {
      buffer,
      mimetype: normalizeMimeType(input.mimeType),
      originalname: input.fileName || 'document',
      size: buffer.length,
    } as Express.Multer.File;
    return this.upload(loanId, borrowerId, pseudoFile);
  }

  async upload(
    loanId: string,
    borrowerId: string,
    file: Express.Multer.File | undefined,
  ): Promise<LoanSupportingDocumentView> {
    let documentId = 'none';
    try {
      const loan = await this.assertBorrowerAccess(loanId, borrowerId);
      this.assertMutable(loan);
      this.validateFile(file);
    } catch (error) {
      this.logUploadEvent(loanId, documentId, 'validation', 'failure', error);
      throw error;
    }

    const buffer = file.buffer;
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    const existing = await this.documents
      .findOne({ loanId, borrowerId, sha256, status: DOCUMENT_STATUS })
      .lean()
      .exec();
    if (existing) return this.toView(existing);

    const activeCount = await this.documents
      .countDocuments({ loanId, borrowerId, status: DOCUMENT_STATUS })
      .exec();
    if (activeCount >= this.maxFiles) {
      const error = new AppException(
        ErrorCode.LOAN_SUPPORTING_DOCUMENT_LIMIT_EXCEEDED,
      );
      this.logUploadEvent(loanId, documentId, 'validation', 'failure', error);
      throw error;
    }

    documentId = randomUUID();
    const extension = ALLOWED_TYPES.get(file.mimetype)!;
    const objectKey = `loans/${loanId}/supporting-documents/${documentId}/${sha256}.${extension}`;

    try {
      await this.storage.uploadLoanSupportingDocument({
        body: buffer,
        documentId,
        loanId,
        mimeType: file.mimetype,
        objectKey,
        originalFileName: file.originalname,
        sha256,
      });
      this.logUploadEvent(loanId, documentId, 'storage', 'success');
    } catch (error) {
      this.logUploadEvent(loanId, documentId, 'storage', 'failure', error);
      throw error;
    }

    let document: LoanSupportingDocument;
    try {
      document = await this.documents.create({
        id: documentId,
        loanId,
        borrowerId,
        documentType: DOCUMENT_TYPE,
        originalFileName: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: buffer.length,
        storageBucket: this.bucket,
        storageObjectKey: objectKey,
        sha256,
        status: DOCUMENT_STATUS,
        uploadedAt: new Date(),
        deletedAt: null,
      });
    } catch (error) {
      this.logUploadEvent(loanId, documentId, 'database', 'failure', error);
      const compensated =
        await this.storage.deleteLoanSupportingDocument(objectKey);
      if (!compensated) {
        this.logUploadEvent(
          loanId,
          documentId,
          'compensation',
          'failure',
          'STORAGE_CLEANUP_FAILED',
        );
      }
      if (
        typeof error === 'object' &&
        error !== null &&
        Number((error as { code?: number }).code) === 11000
      ) {
        const concurrent = await this.documents
          .findOne({ loanId, borrowerId, sha256, status: DOCUMENT_STATUS })
          .lean()
          .exec();
        if (concurrent) return this.toView(concurrent);
      }
      throw error;
    }

    this.logUploadEvent(loanId, documentId, 'database', 'success');

    await this.writeAudit(
      'LOAN_SUPPORTING_DOCUMENT_UPLOADED',
      borrowerId,
      loanId,
      {
        documentId,
        originalFileName: file.originalname,
        sizeBytes: buffer.length,
      },
    );
    await this.recordWorkflowEvent({
      aggregateId: loanId,
      eventType: 'LOAN_DOCUMENT_UPLOADED',
      actorId: borrowerId,
      subjectId: borrowerId,
      idempotencyKey: `document-uploaded:${document.id}`,
      details: { documentType: DOCUMENT_TYPE, documentHash: sha256 },
      occurredAt: document.uploadedAt ?? new Date(),
    });
    return this.toView(document);
  }

  private logUploadEvent(
    _loanId: string,
    _documentId: string,
    _stage: 'validation' | 'storage' | 'database' | 'compensation',
    status: 'success' | 'failure',
    reason?: unknown,
  ) {
    if (status === 'failure') {
      const detail =
        reason instanceof AppException
          ? reason.code
          : reason instanceof Error
            ? reason.message
            : reason
              ? String(reason)
              : 'UNKNOWN';
      this.logger.warn({
        event: 'loan_document.failed',
        stage: _stage,
        reason: detail,
      });
    }
  }

  async listForBorrower(
    loanId: string,
    borrowerId: string,
  ): Promise<LoanSupportingDocumentView[]> {
    await this.assertBorrowerAccess(loanId, borrowerId);
    const documents = await this.documents
      .find({ loanId, borrowerId, status: DOCUMENT_STATUS })
      .sort({ uploadedAt: 1, createdAt: 1 })
      .lean()
      .exec();
    return Promise.all(documents.map((document) => this.toView(document)));
  }

  async getForBorrower(
    loanId: string,
    borrowerId: string,
    documentId: string,
  ): Promise<LoanSupportingDocumentView> {
    await this.assertBorrowerAccess(loanId, borrowerId);
    const document = await this.findUploaded(loanId, borrowerId, documentId);
    return this.toView(document);
  }

  async remove(
    loanId: string,
    borrowerId: string,
    documentId: string,
  ): Promise<{ id: string; status: 'DELETED' }> {
    const loan = await this.assertBorrowerAccess(loanId, borrowerId);
    this.assertMutable(loan);
    const document = await this.findUploaded(loanId, borrowerId, documentId);
    await this.documents
      .updateOne(
        { id: document.id, status: DOCUMENT_STATUS },
        { $set: { status: 'DELETED', deletedAt: new Date() } },
      )
      .exec();
    await this.writeAudit(
      'LOAN_SUPPORTING_DOCUMENT_DELETED',
      borrowerId,
      loanId,
      {
        documentId: document.id,
      },
    );
    await this.recordWorkflowEvent({
      aggregateId: loanId,
      eventType: 'LOAN_DOCUMENT_REMOVED',
      actorId: borrowerId,
      subjectId: borrowerId,
      idempotencyKey: `document-removed:${document.id}`,
      details: { documentType: DOCUMENT_TYPE, documentHash: document.sha256 },
      occurredAt: new Date(),
    });
    return { id: document.id, status: 'DELETED' };
  }

  private async recordWorkflowEvent(input: {
    aggregateId: string;
    eventType: 'LOAN_DOCUMENT_UPLOADED' | 'LOAN_DOCUMENT_REMOVED';
    actorId: string;
    subjectId: string;
    idempotencyKey: string;
    details: Record<string, string>;
    occurredAt: Date;
  }) {
    if (!this.blockchain) return;
    try {
      await this.blockchain.recordWorkflowEvent({
        aggregateType: 'LOAN',
        ...input,
        actorRole: 'BORROWER',
      });
    } catch {
      this.logger.warn('Blockchain document event recording failed');
    }
  }

  async listForStaff(loanId: string): Promise<LoanSupportingDocumentView[]> {
    const loan = await this.loans
      .findOne({ id: loanId })
      .select('id')
      .lean()
      .exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    const documents = await this.documents
      .find({ loanId, status: DOCUMENT_STATUS })
      .sort({ uploadedAt: 1, createdAt: 1 })
      .lean()
      .exec();
    return Promise.all(documents.map((document) => this.toView(document)));
  }

  async getForStaff(
    loanId: string,
    documentId: string,
  ): Promise<LoanSupportingDocumentView> {
    const loan = await this.loans
      .findOne({ id: loanId })
      .select('id')
      .lean()
      .exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    return this.toView(await this.findUploaded(loanId, undefined, documentId));
  }

  private async assertBorrowerAccess(loanId: string, borrowerId: string) {
    const loan = await this.loans
      .findOne({ id: loanId })
      .select(
        'id borrowerId status applicationStep applicationConsentAt applicationSignatureStatus',
      )
      .lean()
      .exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (loan.borrowerId !== borrowerId) {
      throw new AppException(ErrorCode.ACCESS_DENIED);
    }
    return loan;
  }

  private assertMutable(
    loan: Pick<
      Loan,
      | 'status'
      | 'applicationStep'
      | 'applicationConsentAt'
      | 'applicationSignatureStatus'
    >,
  ) {
    if (
      loan.status !== 'APPLICATION' ||
      !['DRAFT', 'SIGNATURE', 'CONFIRMATION', 'RECEIVED'].includes(
        loan.applicationStep ?? '',
      ) ||
      loan.applicationConsentAt ||
      loan.applicationSignatureStatus === 'SIGNED'
    ) {
      throw new AppException(ErrorCode.LOAN_SUPPORTING_DOCUMENT_STATE_INVALID);
    }
  }

  private validateFile(
    file: Express.Multer.File | undefined,
  ): asserts file is Express.Multer.File {
    if (!file?.buffer?.length) {
      throw new AppException(ErrorCode.LOAN_SUPPORTING_DOCUMENT_INVALID_TYPE);
    }
    if (
      file.buffer.length > this.maxSizeBytes ||
      file.size > this.maxSizeBytes
    ) {
      throw new AppException(ErrorCode.LOAN_SUPPORTING_DOCUMENT_TOO_LARGE);
    }
    const detectedMime = detectMimeTypeFromMagicBytes(file.buffer);
    if (!detectedMime || !ALLOWED_TYPES.has(detectedMime)) {
      throw new AppException(ErrorCode.LOAN_SUPPORTING_DOCUMENT_INVALID_TYPE);
    }
    file.mimetype = detectedMime;
  }

  private async findUploaded(
    loanId: string,
    borrowerId: string | undefined,
    documentId: string,
  ) {
    const query: Record<string, unknown> = {
      loanId,
      id: documentId,
      status: DOCUMENT_STATUS,
    };
    if (borrowerId) query.borrowerId = borrowerId;
    const document = await this.documents.findOne(query).lean().exec();
    if (!document)
      throw new AppException(ErrorCode.LOAN_SUPPORTING_DOCUMENT_NOT_FOUND);
    return document;
  }

  private async toView(document: any): Promise<LoanSupportingDocumentView> {
    const viewUrl =
      document.status === DOCUMENT_STATUS
        ? await this.storage.createLoanSupportingDocumentReadUrl(
            document.storageObjectKey,
            document.originalFileName,
            document.mimeType,
          )
        : null;
    return {
      id: document.id,
      loanId: document.loanId,
      borrowerId: document.borrowerId,
      documentType: document.documentType,
      originalFileName: document.originalFileName,
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
      status: document.status,
      uploadedAt: document.uploadedAt ?? null,
      deletedAt: document.deletedAt ?? null,
      viewUrl,
    };
  }

  private async writeAudit(
    action: string,
    actorUserId: string,
    targetId: string,
    metadata: Record<string, unknown>,
  ) {
    try {
      await this.auditLogs.create({
        action,
        actorUserId,
        result: 'SUCCESS',
        targetId,
        targetType: 'LOAN_SUPPORTING_DOCUMENT',
        metadata,
      });
    } catch {
      this.logger.warn(
        'Unable to write supporting-document audit for [redacted]',
      );
    }
  }
}
