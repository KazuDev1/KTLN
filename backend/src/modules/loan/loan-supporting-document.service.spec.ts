import { LoanSupportingDocumentService } from './loan-supporting-document.service';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';

function query<T>(value: T) {
  const chain: any = {
    exec: jest.fn().mockResolvedValue(value),
    lean: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
  };
  return chain;
}

describe('LoanSupportingDocumentService', () => {
  let service: LoanSupportingDocumentService;
  let loans: any;
  let documents: any;
  let auditLogs: any;
  let storage: any;

  const draftLoan = {
    id: 'loan-1',
    borrowerId: 'borrower-1',
    status: 'APPLICATION',
    applicationStep: 'DRAFT',
    applicationSignatureStatus: 'PENDING',
  };
  const pdf = {
    buffer: Buffer.from('%PDF-1.7 test document'),
    fieldname: 'file',
    filename: 'purpose.pdf',
    mimetype: 'application/pdf',
    originalname: 'purpose.pdf',
    encoding: '7bit',
    size: Buffer.byteLength('%PDF-1.7 test document'),
    stream: undefined,
    destination: '',
    path: '',
  } as any;

  beforeEach(() => {
    loans = { findOne: jest.fn(() => query(draftLoan)) };
    documents = {
      findOne: jest.fn(() => query(null)),
      countDocuments: jest.fn(() => query(0)),
      create: jest.fn(async (value) => value),
      find: jest.fn(() => query([])),
      updateOne: jest.fn(() => query({ acknowledged: true })),
    };
    auditLogs = { create: jest.fn().mockResolvedValue(true) };
    storage = {
      uploadLoanSupportingDocument: jest.fn().mockResolvedValue({}),
      createLoanSupportingDocumentReadUrl: jest
        .fn()
        .mockResolvedValue('https://minio.test/signed'),
      deleteLoanSupportingDocument: jest.fn().mockResolvedValue(true),
    };
    service = new LoanSupportingDocumentService(
      loans,
      documents,
      auditLogs,
      storage,
      {
        get: jest.fn(
          (key: string) =>
            ({
              'storage.maxSupportingDocuments': 5,
              'storage.maxSupportingDocumentSizeBytes': 10 * 1024 * 1024,
              'storage.supportingDocumentBucket': 'loan-document-private',
            })[key],
        ),
      } as any,
    );
  });

  it('accepts a PDF with matching magic bytes and stores only metadata', async () => {
    const result = await service.upload('loan-1', 'borrower-1', pdf);

    expect(storage.uploadLoanSupportingDocument).toHaveBeenCalledTimes(1);
    expect(documents.create).toHaveBeenCalledWith(
      expect.objectContaining({
        borrowerId: 'borrower-1',
        documentType: 'PURPOSE_SUPPORTING_DOCUMENT',
        loanId: 'loan-1',
        mimeType: 'application/pdf',
        status: 'UPLOADED',
        storageBucket: 'loan-document-private',
      }),
    );
    expect(result.viewUrl).toBe('https://minio.test/signed');
    expect(auditLogs.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'LOAN_SUPPORTING_DOCUMENT_UPLOADED' }),
    );
  });

  it('keeps supporting documents mutable while the application waits for signature', async () => {
    loans.findOne.mockReturnValueOnce(
      query({ ...draftLoan, status: 'APPLICATION', applicationStep: 'SIGNATURE' }),
    );

    await expect(
      service.upload('loan-1', 'borrower-1', pdf),
    ).resolves.toEqual(expect.objectContaining({ status: 'UPLOADED' }));
    expect(documents.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'UPLOADED' }),
    );
  });

  it('rejects spoofed MIME/magic bytes before storage', async () => {
    await expect(
      service.upload('loan-1', 'borrower-1', {
        ...pdf,
        buffer: Buffer.from('not-a-pdf'),
      }),
    ).rejects.toMatchObject({
      code: ErrorCode.LOAN_SUPPORTING_DOCUMENT_INVALID_TYPE,
    });
    expect(storage.uploadLoanSupportingDocument).not.toHaveBeenCalled();
  });

  it('enforces borrower ownership and mutable draft state', async () => {
    await expect(
      service.upload('loan-1', 'other-borrower', pdf),
    ).rejects.toMatchObject({
      code: ErrorCode.ACCESS_DENIED,
    });

    loans.findOne.mockReturnValueOnce(
      query({
        ...draftLoan,
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
        applicationSignatureStatus: 'SIGNED',
      }),
    );
    await expect(
      service.upload('loan-1', 'borrower-1', pdf),
    ).rejects.toMatchObject({
      code: ErrorCode.LOAN_SUPPORTING_DOCUMENT_STATE_INVALID,
    });
  });

  it('is idempotent for the same file hash and enforces the five-file limit', async () => {
    const existing = {
      ...draftLoan,
      id: 'document-1',
      documentType: 'PURPOSE_SUPPORTING_DOCUMENT',
      originalFileName: 'purpose.pdf',
      mimeType: 'application/pdf',
      sizeBytes: pdf.buffer.length,
      storageBucket: 'loan-document-private',
      storageObjectKey: 'loans/loan-1/supporting-documents/document-1/hash.pdf',
      sha256: 'hash',
      status: 'UPLOADED',
      uploadedAt: new Date(),
      deletedAt: null,
    };
    documents.findOne.mockReturnValueOnce(query(existing));
    await service.upload('loan-1', 'borrower-1', pdf);
    expect(storage.uploadLoanSupportingDocument).not.toHaveBeenCalled();

    documents.findOne.mockReturnValueOnce(query(null));
    documents.countDocuments.mockReturnValueOnce(query(5));
    await expect(
      service.upload('loan-1', 'borrower-1', pdf),
    ).rejects.toMatchObject({
      code: ErrorCode.LOAN_SUPPORTING_DOCUMENT_LIMIT_EXCEEDED,
    });
  });

  it('compensates MinIO when metadata persistence fails', async () => {
    documents.create.mockRejectedValueOnce(new Error('database unavailable'));

    await expect(service.upload('loan-1', 'borrower-1', pdf)).rejects.toThrow(
      'database unavailable',
    );

    expect(storage.uploadLoanSupportingDocument).toHaveBeenCalledTimes(1);
    expect(storage.deleteLoanSupportingDocument).toHaveBeenCalledTimes(1);
  });
});
