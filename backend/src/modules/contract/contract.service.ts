import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'crypto';
import { Model, type PipelineStage } from 'mongoose';

import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { decimalToSafeNumber } from '@common/utils/decimal.util';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { LoanService } from '@modules/loan/loan.service';
import type { LoanProductResponse } from '@modules/loan/dto/loan-product.dto';
import { User } from '@modules/users/schemas/user.schema';
import { LoanSupportingDocument } from '@modules/loan/schemas/loan-supporting-document.schema';

import {
  renderLoanApplicationContractPdf,
  sha256ContractPdf,
} from './loan-application-contract-pdf';
import { buildLoanApplicationDocumentData } from './loan-application-document-data';
import { Contract } from './schemas/contract.schema';
import { SmartCaSigningTransaction } from './schemas/smart-ca-signing-transaction.schema';
import {
  SMART_CA_SIGNING_PROVIDER,
  type SmartCaSigningProvider,
} from '@integrations/integration.types';
import { SignLoanApplicationContractDto } from './dto/sign-loan-application-contract.dto';
import { SignFundedContractDto } from './dto/sign-funded-contract.dto';
import type { ContractStaffQueryDto } from './dto/contract-staff-query.dto';

type ApplicationContractResponse = {
  documentHash: string;
  documentMimeType: string;
  documentUrl: string;
  generatedAt: Date;
  id: string;
  loanId: string;
  previewFingerprint: string;
  signatureMethod: Contract['signatureMethod'];
  signedAt: Date | null;
  signedContractHash: string | null;
  signedContractVersion: number | null;
  smartCaTransactionId: string | null;
  smartCaProviderTransactionId: string | null;
  smartCaCertificateStatus: Contract['smartCaCertificateStatus'];
  status: 'PENDING' | 'ACTIVE';
  version: number;
};

type ContractTerms = {
  amount: number;
  annualInterestRate: number;
  currency: string;
  expectedDisbursementDate: string | null;
  platformFee: number;
  previewFingerprint: string;
  purpose: string;
  repaymentSchedule: Array<{
    dueDate: string | null;
    installmentNumber: number;
    interest: number;
    principal: number;
    total: number;
  }>;
  termMonths: number;
  totalInterest: number;
  totalRepayment: number;
};
type ContractIdentity = {
  fullName: string;
  dateOfBirth: string | null;
  phoneNumber: string | null;
  citizenIdMasked: string | null;
};

const canonicalize = (value: unknown): unknown => {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonicalize(item)]),
    );
  }
  return value;
};

const stableHash = (value: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(canonicalize(value)))
    .digest('hex');

/**
 * Bumped whenever the contract PDF template changes so stored contracts
 * regenerate as a new version instead of serving the outdated layout.
 */
const CONTRACT_TEMPLATE_VERSION = 2;

const iso = (value: unknown): string | null => {
  if (!value) return null;
  const date = new Date(value as string | Date);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class ContractService {
  private readonly logger = new Logger(ContractService.name);

  constructor(
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @InjectModel(SmartCaSigningTransaction.name)
    private readonly smartCaTransactions: Model<SmartCaSigningTransaction>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(EkycProfile.name)
    private readonly ekycProfiles: Model<EkycProfile>,
    @InjectModel(LoanSupportingDocument.name)
    private readonly supportingDocuments: Model<LoanSupportingDocument>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly transactions: TransactionManagerService,
    @Inject(SMART_CA_SIGNING_PROVIDER)
    private readonly smartCaProvider: SmartCaSigningProvider,
    private readonly config: ConfigService,
    private readonly storage: ObjectStorageService,
    private readonly loanService: LoanService,
  ) {}

  listForUser(userId: string) {
    return this.contracts.find({ userId }).sort({ createdAt: -1 }).exec();
  }

  /** Staff oversight list of every contract dossier with signing status. */
  async listForStaff(query: ContractStaffQueryDto) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const match: Record<string, unknown> = {};
    if (query.status) match.status = query.status;
    if (query.type) match.type = query.type;
    if (query.scope) match.scope = query.scope;
    if (query.loanId) match.loanId = query.loanId;
    if (query.fromDate || query.toDate) {
      const createdAt: Record<string, Date> = {};
      if (query.fromDate) createdAt.$gte = new Date(query.fromDate);
      if (query.toDate) {
        const to = new Date(query.toDate);
        to.setUTCHours(23, 59, 59, 999);
        createdAt.$lte = to;
      }
      match.createdAt = createdAt;
    }
    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      match.$or = [
        { userId: pattern },
        { loanId: pattern },
        { id: pattern },
        { smartCaTransactionId: pattern },
      ];
    }

    const pipeline: PipelineStage[] = [
      { $match: match },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: 'id',
          as: 'borrower',
        },
      },
      {
        $lookup: {
          from: 'loans',
          localField: 'loanId',
          foreignField: 'id',
          as: 'loan',
        },
      },
      {
        $set: {
          borrower: { $arrayElemAt: ['$borrower', 0] },
          loan: { $arrayElemAt: ['$loan', 0] },
        },
      },
      {
        $project: {
          _id: 0,
          id: 1,
          userId: 1,
          borrowerName: '$borrower.fullName',
          borrowerEmail: '$borrower.email',
          loanId: 1,
          loanStatus: '$loan.status',
          type: 1,
          scope: 1,
          version: 1,
          status: 1,
          signatureMethod: 1,
          smartCaTransactionId: 1,
          smartCaProviderTransactionId: 1,
          smartCaCertificateStatus: 1,
          documentHash: 1,
          documentSizeBytes: 1,
          generatedAt: 1,
          createdAt: 1,
        },
      },
      { $sort: { createdAt: -1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
    ];

    const [items, totalDocuments, statusBreakdown, signedCount] =
      await Promise.all([
        this.contracts.aggregate(pipeline).exec(),
        this.contracts.countDocuments(match).exec(),
        this.contracts
          .aggregate<{ _id: string; count: number }>([
            { $match: match },
            { $group: { _id: '$status', count: { $sum: 1 } } },
          ])
          .exec(),
        this.contracts.countDocuments({ ...match, status: 'ACTIVE' }).exec(),
      ]);

    const total = totalDocuments ?? 0;
    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      summary: {
        signedCount,
        statusBreakdown: Object.fromEntries(
          statusBreakdown.map((row) => [row._id, row.count]),
        ),
      },
    };
  }

  /** Legacy funded-contract endpoint, retained for the existing post-funding flow. */
  async getByLoan(userId: string, loanId: string) {
    const contract = await this.contracts
      .findOne({
        userId,
        loanId,
        type: 'LOAN',
        $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }],
      })
      .sort({ createdAt: -1 })
      .exec();
    if (!contract) throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    return this.toFundedContractResponse(contract);
  }

  async ensureLoanApplicationContract(
    userId: string,
    loanId: string,
  ): Promise<ApplicationContractResponse> {
    const { identity, loan, terms, documentContext } =
      await this.loadDraftApplicationContext(userId, loanId);
    const materialHash = stableHash({
      identity,
      loanId: loan.id,
      terms,
      templateVersion: CONTRACT_TEMPLATE_VERSION,
    });
    const latest = await this.contracts
      .findOne({ loanId: loan.id, scope: 'APPLICATION', type: 'LOAN' })
      .sort({ version: -1, createdAt: -1 })
      .exec();

    // Signed contracts stay immutable even when the template changes; only
    // unsigned dossiers regenerate under the new layout.
    if (latest?.materialHash === materialHash || latest?.status === 'ACTIVE') {
      await this.projectApplicationContract(loan, latest);
      return this.toApplicationResponse(latest);
    }

    const version = (latest?.version ?? 0) + 1;
    const contractId = randomUUID();
    const generatedAt = new Date();
    const documentData = buildLoanApplicationDocumentData(documentContext, {
      contractId,
      loanId: loan.id,
      version,
      generatedAt,
    });
    const pdf = renderLoanApplicationContractPdf(documentData);
    const documentHash = sha256ContractPdf(pdf);
    const objectKey = `loans/${loan.id}/contracts/application/v${version}/${documentHash}.pdf`;

    try {
      const stored = await this.storage.uploadLoanContractPdf({
        body: pdf,
        documentHash,
        loanId: loan.id,
        objectKey,
        version,
      });
      const contract = new this.contracts({
        id: contractId,
        userId,
        loanId: loan.id,
        type: 'LOAN',
        scope: 'APPLICATION',
        version,
        status: 'PENDING',
        documentHash,
        materialHash,
        documentObjectKey: stored.objectKey,
        documentMimeType: stored.contentType,
        documentSizeBytes: stored.fileSize,
        generatedAt,
        previewFingerprint: terms.previewFingerprint,
        termsSnapshot: terms,
        identitySnapshot: identity,
      });
      await contract.save();
      await this.projectApplicationContract(loan, contract);
      await this.auditLogs.create({
        action: 'LOAN_APPLICATION_CONTRACT_GENERATED',
        actorUserId: userId,
        result: 'SUCCESS',
        targetId: contract.id,
        targetType: 'CONTRACT',
        correlationId: loan.id,
        metadata: { documentHash, loanId: loan.id, version },
      });
      return this.toApplicationResponse(contract);
    } catch (error: unknown) {
      if (error instanceof AppException) throw error;
      const concurrent = await this.contracts
        .findOne({ loanId: loan.id, scope: 'APPLICATION', type: 'LOAN' })
        .sort({ version: -1, createdAt: -1 })
        .exec();
      if (concurrent?.materialHash === materialHash) {
        await this.projectApplicationContract(loan, concurrent);
        return this.toApplicationResponse(concurrent);
      }
      throw new AppException(ErrorCode.LOAN_CONTRACT_GENERATION_FAILED, {
        cause: error,
      });
    }
  }

  async getLoanApplicationContract(
    userId: string,
    loanId: string,
  ): Promise<ApplicationContractResponse> {
    const loan = await this.findOwnedLoan(userId, loanId);
    return this.toApplicationResponse(
      await this.findCurrentApplicationContract(loan),
    );
  }

  async streamLoanApplicationContract(userId: string, loanId: string) {
    const loan = await this.findOwnedLoan(userId, loanId);
    const contract = await this.findCurrentApplicationContract(loan);
    if (
      !contract.documentObjectKey ||
      contract.documentMimeType !== 'application/pdf'
    ) {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
    const stored = await this.storage.readLoanContractObject(
      contract.documentObjectKey,
    );
    return {
      body: stored.body,
      contentType: 'application/pdf',
      contractId: contract.id,
      contractVersion: contract.version,
    };
  }

  async createSmartCaSigningTransaction(
    userId: string,
    loanId: string,
    contractId: string,
  ) {
    const loan = await this.findOwnedLoan(userId, loanId);
    if (!['DRAFT', 'SUBMITTED'].includes(loan.status))
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
    if (loan.currentApplicationContractId !== contractId) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
    }
    const contract = await this.findCurrentApplicationContract(loan);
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
        status: 'PENDING_USER_CONFIRMATION',
      })
      .sort({ createdAt: -1 })
      .exec();
    if (existing && existing.expiresAt > new Date()) {
      return this.toSmartCaTransactionResponse(existing);
    }

    const providerTransaction =
      await this.smartCaProvider.createSigningTransaction({
        action: 'LOAN_APPLICATION_SIGN',
        borrowerId: userId,
        contractHash: contract.documentHash,
        contractId: contract.id,
        contractVersion: contract.version,
        loanId: loan.id,
      });
    const transaction = await this.smartCaTransactions.create({
      action: 'LOAN_APPLICATION_SIGN',
      borrowerId: userId,
      certificateEnvironment: providerTransaction.certificateEnvironment,
      certificateIssuer: providerTransaction.certificateIssuer ?? null,
      certificateSerial: providerTransaction.certificateSerial ?? null,
      certificateStatus: providerTransaction.certificateStatus ?? null,
      certificateSubject: providerTransaction.certificateSubject ?? null,
      contractHash: contract.documentHash,
      contractId: contract.id,
      contractVersion: contract.version,
      environment: providerTransaction.environment,
      expiresAt: providerTransaction.expiresAt,
      loanId: loan.id,
      provider: providerTransaction.provider,
      providerTransactionId: providerTransaction.providerTransactionId,
      signatureValueReference:
        providerTransaction.signatureValueReference ?? null,
      signedAt: providerTransaction.signedAt ?? null,
      status: providerTransaction.status,
    });
    await this.auditLogs.create({
      action: 'LOAN_APPLICATION_SMART_CA_TRANSACTION_CREATED',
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
    return this.toSmartCaTransactionResponse(transaction);
  }

  async getSmartCaSigningTransaction(
    userId: string,
    loanId: string,
    transactionId: string,
  ) {
    const loan = await this.findOwnedLoan(userId, loanId);
    const contract = await this.findCurrentApplicationContract(loan);
    const transaction = await this.findOwnedSmartCaTransaction(
      userId,
      loanId,
      transactionId,
    );
    this.assertSmartCaContractBinding(transaction, loan, contract);
    await this.expireSmartCaTransaction(transaction);
    return this.toSmartCaTransactionResponse(transaction);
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
    const loan = await this.findOwnedLoan(userId, loanId);
    if (!['DRAFT', 'SUBMITTED'].includes(loan.status))
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
    const contract = await this.findCurrentApplicationContract(loan);
    const transaction = await this.findOwnedSmartCaTransaction(
      userId,
      loanId,
      transactionId,
    );
    this.assertSmartCaContractBinding(transaction, loan, contract);
    await this.expireSmartCaTransaction(transaction);
    if (transaction.status === 'SIGNED')
      return this.toSmartCaTransactionResponse(transaction);
    if (transaction.status === 'EXPIRED')
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_EXPIRED);
    if (transaction.status === 'CANCELLED')
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_CANCELLED);
    if (transaction.status !== 'PENDING_USER_CONFIRMATION') {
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

    const signed = await this.contracts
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
            signedContractHash: contract.documentHash,
            signedContractVersion: contract.version,
            signedAt: transaction.signedAt,
            signedByUserId: userId,
            smartCaCertificateStatus: transaction.certificateStatus,
            smartCaProviderTransactionId: transaction.providerTransactionId,
            smartCaTransactionId: transaction.id,
            status: 'ACTIVE',
          },
        },
        { new: true },
      )
      .exec();
    if (!signed) {
      const refreshed = await this.findCurrentApplicationContract(loan);
      if (refreshed.status === 'ACTIVE')
        return this.toSmartCaTransactionResponse(transaction);
      throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
    }
    await this.projectApplicationContract(loan, signed);
    await this.auditLogs.create({
      action: 'LOAN_APPLICATION_SMART_CA_SIGNED',
      actorUserId: userId,
      result: 'SUCCESS',
      targetId: signed.id,
      targetType: 'CONTRACT',
      correlationId: loan.id,
      metadata: {
        providerTransactionId: transaction.providerTransactionId,
        contractHash: signed.documentHash,
        version: signed.version,
      },
    });
    return this.toSmartCaTransactionResponse(transaction);
  }

  async getLoanApplicationReview(userId: string, loanId: string) {
    const loan = await this.findOwnedLoan(userId, loanId);
    const currentContract = await this.findCurrentApplicationContract(loan);
    const identity = currentContract.identitySnapshot as Record<
      string,
      unknown
    >;
    return {
      borrower: {
        citizenIdMasked: String(identity.citizenIdMasked ?? ''),
        fullName: String(identity.fullName ?? ''),
        phoneNumber: String(identity.phoneNumber ?? ''),
      },
      contract: await this.toApplicationResponse(currentContract),
      loan: {
        amount: decimalToSafeNumber(loan.amount),
        annualInterestRate: decimalToSafeNumber(loan.annualInterestRate),
        currency: loan.currency ?? 'VND',
        id: loan.id,
        purpose: loan.purpose,
        status: loan.status,
        termMonths: loan.termMonths,
      },
    };
  }

  private async findLoanById(loanId: string): Promise<Loan> {
    const loan = await this.loans.findOne({ id: loanId }).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    return loan;
  }

  async getInvestorLoanApplicationReview(
    _investorUserId: string,
    loanId: string,
  ) {
    const loan = await this.findLoanById(loanId);
    let contract = loan.currentApplicationContractId
      ? await this.contracts
          .findOne({ id: loan.currentApplicationContractId })
          .exec()
      : null;
    if (!contract) {
      contract = await this.contracts
        .findOne({ loanId: loan.id, scope: 'APPLICATION' })
        .sort({ version: -1, createdAt: -1 })
        .exec();
    }
    if (!contract) {
      throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    }
    const identity = (contract.identitySnapshot ?? {}) as Record<
      string,
      unknown
    >;
    return {
      borrower: {
        citizenIdMasked: String(identity.citizenIdMasked ?? ''),
        fullName: String(identity.fullName ?? ''),
        phoneNumber: String(identity.phoneNumber ?? ''),
      },
      contract: await this.toApplicationResponse(contract),
      loan: {
        amount: decimalToSafeNumber(loan.amount),
        annualInterestRate: decimalToSafeNumber(loan.annualInterestRate),
        currency: loan.currency ?? 'VND',
        id: loan.id,
        purpose: loan.purpose,
        status: loan.status,
        termMonths: loan.termMonths,
      },
    };
  }

  async getInvestorLoanApplicationContract(
    _investorUserId: string,
    loanId: string,
  ): Promise<ApplicationContractResponse> {
    const loan = await this.findLoanById(loanId);
    let contract = loan.currentApplicationContractId
      ? await this.contracts
          .findOne({ id: loan.currentApplicationContractId })
          .exec()
      : null;
    if (!contract) {
      contract = await this.contracts
        .findOne({ loanId: loan.id, scope: 'APPLICATION' })
        .sort({ version: -1, createdAt: -1 })
        .exec();
    }
    if (!contract) {
      throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    }
    return this.toApplicationResponse(contract);
  }

  async streamInvestorLoanApplicationContract(
    _investorUserId: string,
    loanId: string,
  ) {
    const loan = await this.findLoanById(loanId);
    let contract = loan.currentApplicationContractId
      ? await this.contracts
          .findOne({ id: loan.currentApplicationContractId })
          .exec()
      : null;
    if (!contract) {
      contract = await this.contracts
        .findOne({ loanId: loan.id, scope: 'APPLICATION' })
        .sort({ version: -1, createdAt: -1 })
        .exec();
    }
    if (!contract) {
      throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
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
    return {
      body: stored.body,
      contentType: 'application/pdf',
      contractId: contract.id,
      contractVersion: contract.version,
    };
  }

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
    const loan = await this.findOwnedLoan(userId, loanId);
    if (!['DRAFT', 'SUBMITTED'].includes(loan.status))
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
    if (loan.currentApplicationContractId !== contractId) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
    }
    const contract = await this.findCurrentApplicationContract(loan);
    if (contract.id !== contractId || contract.status === 'CANCELLED') {
      throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
    }
    if (contract.status === 'ACTIVE') {
      await this.projectApplicationContract(loan, contract);
      return this.toApplicationResponse(contract);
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
      const transaction = await this.findOwnedSmartCaTransaction(
        userId,
        loan.id,
        input.transactionId,
      );
      this.assertSmartCaContractBinding(transaction, loan, contract);
      await this.expireSmartCaTransaction(transaction);
      if (transaction.status === 'EXPIRED')
        throw new AppException(ErrorCode.SMART_CA_TRANSACTION_EXPIRED);
      if (transaction.status !== 'SIGNED')
        throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_SIGNED);
      smartCaTransactionId = transaction.id;
      smartCaProviderTransactionId = transaction.providerTransactionId;
      smartCaCertificateStatus = transaction.certificateStatus;
    } else {
      throw new AppException(ErrorCode.SIGNATURE_METHOD_INVALID);
    }

    const signedAt = new Date();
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
        { new: true },
      )
      .exec();
    if (!signed) {
      const refreshed = await this.findCurrentApplicationContract(loan);
      if (refreshed.status === 'ACTIVE')
        return this.toApplicationResponse(refreshed);
      throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
    }

    await this.projectApplicationContract(loan, signed);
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
    return this.toApplicationResponse(signed);
  }

  /** Legacy funded-contract creation; it deliberately does not provision Core Banking. */
  async createForLoan(userId: string, loanId: string) {
    const requested = await this.loans.findOne({ id: loanId }).exec();
    if (!requested) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (requested.borrowerId !== userId) {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN);
    }
    if (requested.status === 'DRAFT') {
      return this.ensureLoanApplicationContract(userId, loanId);
    }

    return this.transactions.runInTransaction(async (session) => {
      const loan = await this.loans
        .findOne({ id: loanId })
        .session(session)
        .exec();
      if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
      if (loan.borrowerId !== userId) {
        throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN);
      }
      if (loan.status !== 'FUNDED')
        throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
      if (loan.fundedAmount.toString() !== loan.amount.toString()) {
        throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
      }

      const existing = await this.contracts
        .findOne({
          loanId: loan.id,
          type: 'LOAN',
          $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }],
        })
        .session(session)
        .exec();
      if (existing) return this.toFundedContractResponse(existing);

      const ekyc = await this.ekycProfiles
        .findOne({ userId, status: 'APPROVED' })
        .session(session)
        .exec();
      if (!ekyc) throw new AppException(ErrorCode.EKYC_NOT_APPROVED);

      const identitySnapshot = {
        citizenIdMasked: ekyc.citizenIdMasked,
        dateOfBirth: ekyc.dateOfBirth,
        fullName: ekyc.fullName,
        permanentAddress: ekyc.permanentAddress,
      };
      const termsSnapshot = {
        amount: decimalToSafeNumber(loan.amount),
        annualInterestRate: decimalToSafeNumber(loan.annualInterestRate),
        currency: loan.currency ?? 'VND',
        expectedDisbursementDate: loan.expectedDisbursementDate,
        loanProductId: loan.loanProductId,
        platformFee: loan.acceptedPlatformFee
          ? decimalToSafeNumber(loan.acceptedPlatformFee)
          : 0,
        platformFeeTiming: 'DISBURSEMENT',
        purpose: loan.purpose,
        termMonths: loan.termMonths,
      };
      const contract = new this.contracts({
        documentHash: stableHash({
          identitySnapshot,
          loanId: loan.id,
          termsSnapshot,
          userId,
        }),
        identitySnapshot,
        loanId: loan.id,
        scope: 'FUNDED',
        status: 'PENDING',
        termsSnapshot,
        type: 'LOAN',
        userId,
        version: 1,
      });
      try {
        await contract.save({ session });
      } catch (error: unknown) {
        if ((error as { code?: unknown })?.code === 11000) {
          const concurrent = await this.contracts
            .findOne({
              loanId: loan.id,
              type: 'LOAN',
              $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }],
            })
            .session(session)
            .exec();
          if (concurrent) return this.toFundedContractResponse(concurrent);
        }
        throw error;
      }
      await this.auditLogs.create(
        [
          {
            action: 'CONTRACT_CREATED',
            actorUserId: userId,
            metadata: { documentHash: contract.documentHash, loanId: loan.id },
            result: 'SUCCESS',
            targetId: contract.id,
            targetType: 'CONTRACT',
          },
        ],
        { session },
      );
      return this.toFundedContractResponse(contract);
    });
  }

  /** Signs the borrower-only funded contract required by the current model. */
  async signContract(
    userId: string,
    loanId: string,
    input: SignFundedContractDto | string,
  ) {
    const signingInput: SignFundedContractDto =
      typeof input === 'string'
        ? {
            consentAccepted: true,
            signatureMethod: 'SMART_CA',
            transactionId: input,
          }
        : input;
    if (!signingInput.consentAccepted) {
      throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
    }
    const loan = await this.loans
      .findOne({ id: loanId, borrowerId: userId })
      .exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    const contract = await this.contracts
      .findOne({
        userId,
        loanId,
        type: 'LOAN',
        $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }],
      })
      .exec();
    if (!contract) throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    if (contract.status === 'ACTIVE') return this.toFundedContractResponse(contract);
    if (contract.status !== 'PENDING')
      throw new AppException(ErrorCode.CONTRACT_NOT_SIGNABLE);
    if (loan.status !== 'FUNDED') {
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    }

    const signedAt = new Date();
    const signatureUpdate: Record<string, unknown> = {
      signedContractVersion: contract.version,
      signedContractHash: contract.documentHash,
      signedAt,
      signedByUserId: userId,
    };
    if (signingInput.signatureMethod === 'HANDWRITTEN') {
      const signatureBody = this.decodeHandwrittenSignature(
        signingInput.signatureData,
      );
      const signatureHash = createHash('sha256')
        .update(signatureBody)
        .digest('hex');
      const storedSignature = await this.storage.uploadLoanContractSignature({
        body: signatureBody,
        contractId: contract.id,
        loanId: contract.loanId ?? loanId,
        objectKey: `loans/${loanId}/contracts/funded/v${contract.version}/signatures/${randomUUID()}.png`,
        signatureHash,
        version: contract.version,
      });
      Object.assign(signatureUpdate, {
        signatureMethod: 'HANDWRITTEN',
        signatureHash,
        signatureObjectKey: storedSignature.objectKey,
      });
    } else {
      if (!signingInput.transactionId) {
        throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_FOUND);
      }
      const transaction = await this.findOwnedSmartCaTransaction(
        userId,
        loanId,
        signingInput.transactionId,
      );
      await this.expireSmartCaTransaction(transaction);
      if (transaction.status !== 'SIGNED') {
        throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_SIGNED);
      }
      if (
        transaction.contractId !== contract.id ||
        transaction.contractVersion !== contract.version ||
        transaction.contractHash !== contract.documentHash
      ) {
        throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
      }
      Object.assign(signatureUpdate, {
        signatureMethod: 'SMART_CA',
        smartCaTransactionId: transaction.id,
        smartCaProviderTransactionId: transaction.providerTransactionId,
        smartCaCertificateStatus: transaction.certificateStatus,
        signedContractVersion: transaction.contractVersion,
        signedContractHash: transaction.contractHash,
        signedAt: transaction.signedAt ?? signedAt,
      });
    }
    const signed = await this.contracts
      .findOneAndUpdate(
        {
          id: contract.id,
          userId,
          loanId,
          type: 'LOAN',
          status: 'PENDING',
          $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }],
        },
        { $set: { ...signatureUpdate, status: 'ACTIVE' } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!signed) {
      const refreshed = await this.contracts
        .findOne({ id: contract.id, userId, loanId, type: 'LOAN' })
        .exec();
      if (refreshed?.status === 'ACTIVE') {
        return this.toFundedContractResponse(refreshed);
      }
      throw new AppException(ErrorCode.CONTRACT_STATE_INVALID);
    }
    await this.auditLogs.create({
      action: 'CONTRACT_SIGNED',
      actorUserId: userId,
      result: 'SUCCESS',
      targetId: signed.id,
      targetType: 'CONTRACT',
      correlationId: loanId,
      metadata: {
        scope: 'FUNDED',
        signatureMethod: signed.signatureMethod,
        contractVersion: signed.version,
      },
    });
    try {
      await this.loanService.orchestrateFundedLoan(loanId, userId);
    } catch (error: unknown) {
      // Signing is durable even when a downstream core/payout dependency is
      // temporarily unavailable; the staff orchestration endpoint retries it.
      this.logger.error(
        `Funded loan orchestration deferred for ${loanId}: ${
          error instanceof AppException ? error.code : 'UNKNOWN_ERROR'
        }`,
      );
      await this.auditLogs
        .create([
          {
            action: 'FUNDED_ORCHESTRATION_DEFERRED',
            actorUserId: userId,
            result: 'FAILURE',
            targetId: loanId,
            targetType: 'LOAN',
            metadata: {
              errorCode:
                error instanceof AppException
                  ? error.code
                  : ErrorCode.INTERNAL_SERVER_ERROR,
            },
          },
        ])
        .catch(() => undefined);
    }
    return this.toFundedContractResponse(signed);
  }

  private toFundedContractResponse(contract: Contract) {
    const terms = (contract.termsSnapshot ?? {}) as Record<string, unknown>;
    return {
      id: contract.id,
      contractNumber: contract.referenceCode ?? contract.id,
      loanId: contract.loanId,
      amount: String(terms.amount ?? 0),
      termMonths: Number(terms.termMonths ?? 0),
      currency: String(terms.currency ?? 'VND'),
      status: contract.status,
      signatureMethod: contract.signatureMethod ?? null,
      signedAt: contract.signedAt ?? null,
      signedByUserId: contract.signedByUserId ?? null,
      createdAt: contract.createdAt,
    };
  }

  private async loadDraftApplicationContext(userId: string, loanId: string) {
    const loan = await this.findOwnedLoan(userId, loanId);
    if (!['DRAFT', 'SUBMITTED'].includes(loan.status))
      throw new AppException(ErrorCode.LOAN_CONTRACT_NOT_READY);
    const [user, ekyc, products, supportingDocuments] = await Promise.all([
      this.users.findOne({ id: userId }).exec(),
      this.ekycProfiles.findOne({ userId, status: 'APPROVED' }).exec(),
      this.loanService
        .listProducts(userId)
        .catch((): LoanProductResponse[] => []),
      this.supportingDocuments
        .find({ loanId: loan.id, borrowerId: userId, status: 'UPLOADED' })
        .sort({ uploadedAt: 1, createdAt: 1 })
        .lean()
        .exec(),
    ]);
    if (!user || !ekyc) throw new AppException(ErrorCode.EKYC_NOT_APPROVED);
    if (
      loan.amount == null ||
      loan.termMonths == null ||
      loan.annualInterestRate == null ||
      loan.acceptedInterestRatePerPeriod == null ||
      loan.loanProductId == null
    ) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_INPUT_INCOMPLETE);
    }
    let preview =
      loan.draftRepaymentPreview ?? loan.acceptedRepaymentPreview ?? null;
    if (!preview || typeof preview !== 'object') {
      if (loan.status !== 'DRAFT') {
        throw new AppException(ErrorCode.LOAN_CONTRACT_INPUT_INCOMPLETE);
      }
      try {
        // Older DRAFT records predate draftRepaymentPreview. Rebuild the
        // preview through LoanService's canonical Fineract path, then persist
        // it so subsequent generation requests are idempotent.
        preview = (await this.loanService.previewRepayment(
          userId,
          loan.id,
        )) as unknown as Record<string, unknown>;
        await this.loans
          .findOneAndUpdate(
            {
              id: loan.id,
              borrowerId: userId,
              status: { $in: ['DRAFT', 'SUBMITTED'] },
            },
            {
              $set: {
                draftRepaymentPreview: {
                  ...preview,
                  currency: loan.currency ?? 'VND',
                },
              },
            },
          )
          .exec();
      } catch (error: unknown) {
        if (error instanceof AppException) throw error;
        throw new AppException(ErrorCode.LOAN_CONTRACT_INPUT_INCOMPLETE, {
          cause: error,
        });
      }
    }
    const data = preview;
    const installments = Array.isArray(data.installments)
      ? data.installments
      : [];
    const product = products.find(
      (item) => String(item.id) === String(loan.loanProductId),
    );
    const identity: ContractIdentity = {
      fullName: ekyc.fullName ?? user.fullName,
      dateOfBirth: iso(ekyc.dateOfBirth ?? user.dateOfBirth),
      phoneNumber: user.phoneNumber ?? null,
      citizenIdMasked: ekyc.citizenIdMasked ?? null,
    };
    const terms: ContractTerms = {
      amount: decimalToSafeNumber(loan.amount),
      annualInterestRate: decimalToSafeNumber(loan.annualInterestRate),
      currency: String(data.currency ?? loan.currency ?? 'VND'),
      expectedDisbursementDate: iso(loan.expectedDisbursementDate),
      platformFee: Number(data.platformFee ?? 0),
      previewFingerprint: String(data.previewFingerprint ?? ''),
      purpose: loan.purpose ?? '',
      repaymentSchedule: installments.map((item, index) => {
        const row = item as Record<string, unknown>;
        return {
          installmentNumber: Number(row.installmentNumber ?? index + 1),
          dueDate: iso(row.dueDate),
          principal: Number(row.principal ?? 0),
          interest: Number(row.interest ?? 0),
          total: Number(row.total ?? 0),
        };
      }),
      termMonths: loan.termMonths,
      totalInterest: Number(data.totalInterest ?? 0),
      totalRepayment: Number(data.totalRepayment ?? 0),
    };
    if (!terms.previewFingerprint || !Number.isFinite(terms.totalRepayment)) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_INPUT_INCOMPLETE);
    }
    const documentContext = {
      identity,
      borrowerId: userId,
      email: user.email ?? null,
      address: ekyc.currentAddress ?? ekyc.permanentAddress ?? null,
      ekycStatus: ekyc.status ?? null,
      loan: {
        productId: product?.id ?? loan.loanProductId ?? null,
        productName: product?.name ?? null,
        productShortName: product?.shortName ?? null,
        purposeCategory: product?.purposeCategory ?? null,
        purpose: loan.purpose ?? '',
        amount: terms.amount,
        currency: terms.currency,
        termMonths: terms.termMonths,
        requestedInterestRatePerPeriod:
          loan.acceptedInterestRatePerPeriod == null
            ? null
            : decimalToSafeNumber(loan.acceptedInterestRatePerPeriod),
        annualInterestRate: terms.annualInterestRate,
        interestCalculationMethod:
          loan.productAmortizationType ?? product?.amortizationType ?? null,
        amortizationType:
          loan.productAmortizationType ?? product?.amortizationType ?? null,
        interestType: loan.productInterestType ?? product?.interestType ?? null,
        expectedDisbursementDate: terms.expectedDisbursementDate,
        installmentCount: terms.repaymentSchedule.length,
      },
      repaymentSummary: {
        principal: terms.amount,
        totalInterest: terms.totalInterest,
        platformFee: terms.platformFee,
        totalFees: Number(data.totalFees ?? terms.platformFee),
        totalCost: Number(
          data.totalCost ?? terms.totalInterest + terms.platformFee,
        ),
        totalRepayment: terms.totalRepayment,
      },
      repaymentSchedule: terms.repaymentSchedule.map((row) => ({
        ...row,
        fee: 0,
      })),
      supportingDocuments: supportingDocuments.map((document) => ({
        originalFileName: document.originalFileName,
        mimeType: document.mimeType,
        uploadedAt: iso(document.uploadedAt),
      })),
      previewFingerprint: terms.previewFingerprint,
    };
    return { identity, loan, terms, documentContext };
  }

  private async findOwnedLoan(userId: string, loanId: string) {
    const loan = await this.loans
      .findOne({ id: loanId, borrowerId: userId })
      .exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    return loan;
  }

  private decodeHandwrittenSignature(
    signatureData: string | undefined,
  ): Buffer {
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

  private async findCurrentApplicationContract(loan: Loan) {
    const contract = await this.contracts
      .findOne({
        id: loan.currentApplicationContractId,
        loanId: loan.id,
        scope: 'APPLICATION',
        type: 'LOAN',
      })
      .exec();
    if (!contract) throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    return contract;
  }

  private async projectApplicationContract(loan: Loan, contract: Contract) {
    await this.loans
      .findOneAndUpdate(
        { id: loan.id, borrowerId: loan.borrowerId },
        {
          $set: {
            currentApplicationContractId: contract.id,
            currentApplicationContractVersion: contract.version,
            applicationSignatureStatus:
              contract.status === 'ACTIVE' ? 'SIGNED' : 'PENDING',
            signedApplicationContractHash:
              contract.status === 'ACTIVE' ? contract.documentHash : null,
            applicationContractSignedAt:
              contract.status === 'ACTIVE' ? contract.signedAt : null,
          },
        },
      )
      .exec();
  }

  private async findOwnedSmartCaTransaction(
    userId: string,
    loanId: string,
    transactionId: string,
  ) {
    const transaction = await this.smartCaTransactions
      .findOne({
        borrowerId: userId,
        id: transactionId,
        loanId,
      })
      .exec();
    if (!transaction)
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_FOUND);
    return transaction;
  }

  private assertSmartCaContractBinding(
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

  private async expireSmartCaTransaction(
    transaction: SmartCaSigningTransaction,
  ) {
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
    }
  }

  private toSmartCaTransactionResponse(transaction: SmartCaSigningTransaction) {
    return {
      transactionId: transaction.id,
      providerTransactionId: transaction.providerTransactionId,
      provider: transaction.provider,
      environment: transaction.environment,
      status: transaction.status,
      contractId: transaction.contractId,
      contractVersion: transaction.contractVersion,
      contractHash: transaction.contractHash,
      expiresAt: transaction.expiresAt,
      signedAt: transaction.signedAt ?? null,
      certificateEnvironment: transaction.certificateEnvironment,
      certificateStatus: transaction.certificateStatus ?? null,
    };
  }

  private async toApplicationResponse(
    contract: Contract,
  ): Promise<ApplicationContractResponse> {
    if (
      !contract.documentObjectKey ||
      !contract.documentMimeType ||
      !contract.generatedAt
    ) {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
    return {
      id: contract.id,
      loanId: contract.loanId!,
      version: contract.version,
      status: contract.status === 'ACTIVE' ? 'ACTIVE' : 'PENDING',
      documentHash: contract.documentHash,
      documentMimeType: contract.documentMimeType,
      documentUrl: await this.storage.createLoanContractReadUrl(
        contract.documentObjectKey,
        `loan-contract-v${contract.version}.pdf`,
      ),
      generatedAt: contract.generatedAt,
      previewFingerprint: contract.previewFingerprint ?? '',
      signedAt: contract.signedAt,
      signedContractHash: contract.signedContractHash ?? null,
      signedContractVersion: contract.signedContractVersion ?? null,
      signatureMethod: contract.signatureMethod ?? null,
      smartCaTransactionId: contract.smartCaTransactionId ?? null,
      smartCaProviderTransactionId:
        contract.smartCaProviderTransactionId ?? null,
      smartCaCertificateStatus: contract.smartCaCertificateStatus ?? null,
    };
  }
}
