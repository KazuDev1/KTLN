import { ConfigService } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { createHash } from 'crypto';
import { CONTRACT_PROVIDERS } from './contract.providers';

import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { toDecimal128 } from '@common/utils/decimal.util';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { SMART_CA_SIGNING_PROVIDER } from '@integrations/integration.types';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { LoanService } from '@modules/loan/loan.service';
import { LoanSupportingDocument } from '@modules/loan/schemas/loan-supporting-document.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { SmartCaAccountService } from '@modules/smart-ca/smart-ca-account.service';
import { SmartCaOAuthService } from '@modules/smart-ca/smart-ca-oauth.service';
import { User } from '@modules/users/schemas/user.schema';

import { ContractService } from './contract.service';
import { Contract } from './schemas/contract.schema';
import { SmartCaSigningTransaction } from './schemas/smart-ca-signing-transaction.schema';

const query = <T>(value: T) => ({
  exec: jest.fn().mockResolvedValue(value),
  sort: jest.fn().mockReturnThis(),
});

describe('ContractService SmartCA signing', () => {
  let service: ContractService;
  let contractModel: any;
  let transactionModel: any;
  let loanModel: any;
  let userModel: any;
  let ekycModel: any;
  let supportingDocumentModel: any;
  let auditModel: any;
  let storage: any;
  let provider: any;
  let config: any;

  const borrowerId = 'borrower-1';
  const loanId = '46188047-3f87-47c9-96fd-fba449cb9462';
  const contractId = 'contract-v1';
  const transactionId = 'transaction-v1';
  const contractPdf = Buffer.from('%PDF-1.4\nunit test contract\n%%EOF\n');
  const contractHash = createHash('sha256').update(contractPdf).digest('hex');

  const loan = {
    id: loanId,
    borrowerId,
    status: 'APPLICATION',
    applicationStep: 'DRAFT',
    amount: toDecimal128(1_000_000),
    annualInterestRate: toDecimal128(18),
    acceptedInterestRatePerPeriod: toDecimal128(1.5),
    currency: 'VND',
    loanProductId: 1,
    expectedDisbursementDate: new Date('2026-08-20T00:00:00.000Z'),
    purpose: 'Education',
    termMonths: 12,
    currentApplicationContractId: contractId,
    draftRepaymentPreview: {
      currency: 'VND',
      installments: [],
      previewFingerprint: 'preview-fingerprint-v1',
      totalInterest: 90_000,
      totalRepayment: 1_090_000,
    },
  };

  const baseContract = () => ({
    id: contractId,
    loanId,
    userId: borrowerId,
    scope: 'APPLICATION',
    type: 'LOAN',
    version: 1,
    status: 'PENDING',
    documentHash: contractHash,
    documentMimeType: 'application/pdf',
    documentObjectKey: 'loans/contract-v1.pdf',
    generatedAt: new Date(),
    previewFingerprint: 'preview-fingerprint-v1',
    signedAt: null,
  });

  const baseTransaction = (overrides: Record<string, unknown> = {}) => ({
    id: transactionId,
    borrowerId,
    loanId,
    contractId,
    contractVersion: 1,
    contractHash,
    action: 'LOAN_APPLICATION_SIGN',
    provider: 'VNPT_SMART_CA_MOCK',
    providerTransactionId: 'mock-tran-1',
    status: 'PENDING_USER_CONFIRMATION',
    environment: 'MOCK',
    certificateEnvironment: 'MOCK',
    certificateStatus: 'NOT_AVAILABLE_IN_MOCK',
    certificateSerial: null,
    certificateSubject: null,
    certificateIssuer: null,
    signatureValueReference: null,
    signedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    ...overrides,
  });

  beforeEach(async () => {
    contractModel = Object.assign(jest.fn(), {
      findOne: jest.fn(),
      findOneAndUpdate: jest.fn(),
    });
    transactionModel = {
      create: jest.fn(),
      findOne: jest.fn(),
      findOneAndUpdate: jest.fn().mockReturnValue(query(baseTransaction())),
      updateOne: jest.fn().mockReturnValue(query(null)),
    };
    loanModel = { findOne: jest.fn(), findOneAndUpdate: jest.fn() };
    userModel = { findOne: jest.fn() };
    ekycModel = { findOne: jest.fn() };
    supportingDocumentModel = { find: jest.fn() };
    auditModel = { create: jest.fn().mockResolvedValue(undefined) };
    storage = {
      uploadLoanContractPdf: jest.fn(),
      uploadLoanContractSignature: jest
        .fn()
        .mockResolvedValue({ objectKey: 'signature.png' }),
      readLoanContractObject: jest
        .fn()
        .mockResolvedValue({ body: contractPdf }),
      createLoanContractReadUrl: jest
        .fn()
        .mockResolvedValue('https://storage.local/contract.pdf'),
    };
    provider = {
      name: 'VNPT_SMART_CA_MOCK',
      environment: 'MOCK',
      checkCertificate: jest.fn(),
      createSigningTransaction: jest.fn().mockResolvedValue({
        ...baseTransaction(),
        providerTransactionId: 'mock-tran-1',
      }),
      getSigningTransaction: jest.fn(),
      confirmSigningTransaction: jest.fn().mockResolvedValue(
        baseTransaction({
          status: 'SIGNED',
          signedAt: new Date(),
          signatureValueReference: 'mock-signature-1',
        }),
      ),
    };
    transactionModel.create.mockImplementation(
      async (value: Record<string, unknown>) => ({
        ...value,
        id: transactionId,
      }),
    );
    config = {
      get: jest.fn((key: string) =>
        key === 'app.environment' ? 'development' : 'mock',
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContractService,
        ...CONTRACT_PROVIDERS,
        { provide: getModelToken(Contract.name), useValue: contractModel },
        {
          provide: getModelToken(SmartCaSigningTransaction.name),
          useValue: transactionModel,
        },
        { provide: getModelToken(Loan.name), useValue: loanModel },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: getModelToken(EkycProfile.name), useValue: ekycModel },
        {
          provide: getModelToken(LoanSupportingDocument.name),
          useValue: supportingDocumentModel,
        },
        { provide: getModelToken(AuditLog.name), useValue: auditModel },
        {
          provide: TransactionManagerService,
          useValue: {
            runInTransaction: jest
              .fn()
              .mockImplementation(
                async (callback: (session: unknown) => unknown) => callback({}),
              ),
          },
        },
        { provide: SMART_CA_SIGNING_PROVIDER, useValue: provider },
        { provide: ObjectStorageService, useValue: storage },
        {
          provide: LoanService,
          useValue: {
            previewRepayment: jest.fn(),
            orchestrateFundedLoan: jest.fn(),
            commitApplicationSubmissionAfterSignature: jest
              .fn()
              .mockResolvedValue({ loan, transitioned: true }),
            finalizeApplicationSubmissionAfterSignature: jest
              .fn()
              .mockResolvedValue(loan),
          },
        },
        {
          provide: SmartCaAccountService,
          useValue: { selectCredential: jest.fn() },
        },
        {
          provide: SmartCaOAuthService,
          useValue: { getAccessToken: jest.fn() },
        },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();
    // ConfigService is injected by its class token, so replace the token in the module test graph.
    service = module.get(ContractService);
    loanModel.findOne.mockReturnValue(query(loan));
    loanModel.findOneAndUpdate.mockReturnValue(query(loan));
    contractModel.findOne.mockReturnValue(query(baseContract()));
    contractModel.findOneAndUpdate.mockReturnValue(
      query({
        ...baseContract(),
        status: 'ACTIVE',
        signatureMethod: 'SMART_CA',
      }),
    );
    transactionModel.findOne.mockReturnValue(query(null));
    transactionModel.updateOne.mockReturnValue(query({ acknowledged: true }));
  });

  it('refuses certificate lookup for a loan owned by another borrower before contacting VNPT', async () => {
    loanModel.findOne.mockReturnValue(query(null));
    provider.checkCertificate = jest.fn();
    await expect(
      service.checkSmartCaCertificate(borrowerId, loanId, '123456789012'),
    ).rejects.toMatchObject({ code: ErrorCode.LOAN_NOT_FOUND });
    expect(provider.checkCertificate).not.toHaveBeenCalled();
  });

  it('refuses a SmartCA identity that does not match approved eKYC', async () => {
    ekycModel.findOne.mockReturnValue({
      ...query({ citizenIdHash: 'wrong' }),
      select: jest.fn().mockReturnThis(),
    });
    provider.checkCertificate = jest.fn();
    await expect(
      service.checkSmartCaCertificate(borrowerId, loanId, '123456789012'),
    ).rejects.toMatchObject({ code: ErrorCode.EKYC_NOT_APPROVED });
    expect(provider.checkCertificate).not.toHaveBeenCalled();
  });

  it('creates a pending SmartCA mock transaction without signing automatically', async () => {
    const result = await service.createSmartCaSigningTransaction(
      borrowerId,
      loanId,
      contractId,
    );
    expect(result).toEqual(
      expect.objectContaining({
        contractHash,
        status: 'PENDING_USER_CONFIRMATION',
        provider: 'VNPT_SMART_CA_MOCK',
      }),
    );
    expect(provider.createSigningTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'LOAN_APPLICATION_SIGN',
        borrowerId,
        contractHash,
        contractVersion: 1,
      }),
    );
    expect(transactionModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'CREATED',
      }),
    );
    expect(transactionModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'CREATED' }),
      expect.objectContaining({
        $set: expect.objectContaining({
          status: 'PENDING_USER_CONFIRMATION',
          certificateStatus: 'NOT_AVAILABLE_IN_MOCK',
        }),
      }),
      expect.objectContaining({ returnDocument: 'after' }),
    );
  });

  it('confirms the mock transaction and activates the exact contract', async () => {
    transactionModel.findOne.mockReturnValue(query(baseTransaction()));
    const result = await service.confirmSmartCaSigningTransaction(
      borrowerId,
      loanId,
      transactionId,
    );
    expect(result.status).toBe('SIGNED');
    expect(provider.confirmSigningTransaction).toHaveBeenCalledWith(
      'mock-tran-1',
    );
    expect(contractModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ documentHash: contractHash, version: 1 }),
      expect.objectContaining({
        $set: expect.objectContaining({ signatureMethod: 'SMART_CA' }),
      }),
      expect.objectContaining({ returnDocument: 'after' }),
    );
  });

  it('rejects an unconfirmed transaction when the sign endpoint is used', async () => {
    transactionModel.findOne.mockReturnValue(query(baseTransaction()));
    await expect(
      service.signLoanApplicationContract(
        borrowerId,
        loanId,
        contractId,
        true,
        {
          contractId,
          consentAccepted: true,
          signatureMethod: 'SMART_CA',
          transactionId,
        },
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.SMART_CA_TRANSACTION_NOT_SIGNED,
    });
  });

  it('rejects an expired transaction', async () => {
    transactionModel.findOne.mockReturnValue(
      query(baseTransaction({ expiresAt: new Date(Date.now() - 1_000) })),
    );
    await expect(
      service.confirmSmartCaSigningTransaction(
        borrowerId,
        loanId,
        transactionId,
      ),
    ).rejects.toMatchObject({ code: ErrorCode.SMART_CA_TRANSACTION_EXPIRED });
    expect(provider.confirmSigningTransaction).not.toHaveBeenCalled();
  });

  it('does not reveal a transaction owned by another borrower', async () => {
    transactionModel.findOne.mockReturnValue(query(null));
    loanModel.findOne.mockReturnValue(query(null));
    await expect(
      service.getSmartCaSigningTransaction(
        'other-borrower',
        loanId,
        transactionId,
      ),
    ).rejects.toMatchObject({ code: ErrorCode.LOAN_NOT_FOUND });
  });

  it('rejects a transaction bound to another contract version or hash', async () => {
    transactionModel.findOne.mockReturnValue(
      query(baseTransaction({ contractVersion: 2 })),
    );
    await expect(
      service.confirmSmartCaSigningTransaction(
        borrowerId,
        loanId,
        transactionId,
      ),
    ).rejects.toMatchObject({ code: ErrorCode.SMART_CA_CONTRACT_MISMATCH });
  });

  it('makes duplicate confirmation idempotent after the transaction is signed', async () => {
    transactionModel.findOne.mockReturnValue(
      query(
        baseTransaction({
          status: 'SIGNED',
          signedAt: new Date(),
        }),
      ),
    );
    const result = await service.confirmSmartCaSigningTransaction(
      borrowerId,
      loanId,
      transactionId,
    );
    expect(result.status).toBe('SIGNED');
    expect(provider.confirmSigningTransaction).not.toHaveBeenCalled();
  });

  it('fails closed when the VNPT adapter is not configured', async () => {
    provider.createSigningTransaction.mockRejectedValueOnce(
      new AppException(ErrorCode.SMART_CA_NOT_CONFIGURED),
    );
    await expect(
      service.createSmartCaSigningTransaction(borrowerId, loanId, contractId),
    ).rejects.toMatchObject({ code: ErrorCode.SMART_CA_NOT_CONFIGURED });
  });

  it('disables mock confirmation in production', async () => {
    config.get.mockImplementation((key: string) =>
      key === 'app.environment' ? 'production' : 'mock',
    );
    await expect(
      service.confirmSmartCaSigningTransaction(
        borrowerId,
        loanId,
        transactionId,
      ),
    ).rejects.toMatchObject({ code: ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE });
  });

  it('keeps handwritten signing available', async () => {
    const result = await service.signLoanApplicationContract(
      borrowerId,
      loanId,
      contractId,
      true,
      {
        contractId,
        consentAccepted: true,
        signatureData: 'data:image/png;base64,iVBORw0KGgo=',
        signatureMethod: 'HANDWRITTEN',
      },
    );
    expect(result.status).toBe('ACTIVE');
    expect(storage.uploadLoanContractSignature).toHaveBeenCalled();
  });

  it('signs the borrower-only funded contract and returns terms from its snapshot', async () => {
    const fundedContract = {
      ...baseContract(),
      referenceCode: 'HD-0001',
      scope: 'FUNDED',
      termsSnapshot: { amount: 1_000_000, currency: 'VND', termMonths: 12 },
    };
    const signedFundedContract = {
      ...fundedContract,
      status: 'ACTIVE',
      signatureMethod: 'HANDWRITTEN',
      signedAt: new Date(),
      signedByUserId: borrowerId,
    };
    loanModel.findOne.mockReturnValueOnce(query({ ...loan, status: 'FUNDED' }));
    contractModel.findOne.mockReturnValueOnce(query(fundedContract));
    contractModel.findOneAndUpdate.mockReturnValueOnce(
      query(signedFundedContract),
    );

    const result = await service.signContract(borrowerId, loanId, {
      consentAccepted: true,
      signatureData: 'data:image/png;base64,iVBORw0KGgo=',
      signatureMethod: 'HANDWRITTEN',
    });

    expect(result).toMatchObject({
      amount: '1000000',
      contractNumber: 'HD-0001',
      currency: 'VND',
      status: 'ACTIVE',
      termMonths: 12,
    });
    expect(contractModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'PENDING',
        $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }],
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          signatureMethod: 'HANDWRITTEN',
          status: 'ACTIVE',
        }),
      }),
      { returnDocument: 'after' },
    );
  });
});
