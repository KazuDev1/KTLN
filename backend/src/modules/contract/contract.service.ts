import { toFundedContractResponse } from './funded-contract-response.mapper';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'crypto';
import { Model, type PipelineStage } from 'mongoose';

import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import {
  decimalToSafeNumber,
  decimalToScaledInteger,
} from '@common/utils/decimal.util';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import type { TransactionClient } from '@infra/database/transaction/transaction-manager.service';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { LoanService } from '@modules/loan/loan.service';
import type { LoanProductResponse } from '@modules/loan/dto/loan-product.dto';
import { User } from '@modules/users/schemas/user.schema';
import { LoanSupportingDocument } from '@modules/loan/schemas/loan-supporting-document.schema';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { InvestorAcceptance } from '@modules/investment/schemas/investor-acceptance.schema';
import { SmartCaAccountService } from '@modules/smart-ca/smart-ca-account.service';
import { SmartCaOAuthService } from '@modules/smart-ca/smart-ca-oauth.service';

import {
  renderLoanApplicationContractPdf,
  sha256ContractPdf,
} from './loan-application-contract-pdf';
import { buildLoanApplicationDocumentData } from './loan-application-document-data';
import type { LoanApplicationDocumentData } from './loan-application-document-data';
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
  signedByUserId: string | null;
  signatureHash: string | null;
  signatureReference: string | null;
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
  grossPrincipal: number;
  netDisbursementAmount: number;
  annualInterestRate: number;
  currency: string;
  expectedDisbursementDate: string | null;
  platformFee: number;
  platformFeeSnapshot: Record<string, unknown>;
  earlySettlementPolicy?: import('@modules/loan/early-settlement.policy').EarlySettlementPolicy | null;
  platformFeeBreakdown: Record<string, unknown>;
  totalFees: number;
  totalCost: number;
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
const SMART_CA_MAX_PDF_BYTES = 10 * 1024 * 1024;
const SMART_CA_MAX_SIGNED_PDF_BYTES = 15 * 1024 * 1024;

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
  private readonly smartCaPolls = new Map<string, Promise<SmartCaSigningTransaction>>();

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
    private readonly smartCaAccount: SmartCaAccountService,
    private readonly smartCaOAuth: SmartCaOAuthService,
    @Optional()
    @InjectModel(Investment.name)
    private readonly investments?: Model<Investment>,
    @Optional()
    @InjectModel(InvestorAcceptance.name)
    private readonly investorAcceptances?: Model<InvestorAcceptance>,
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
          signatureMethod: {
            $ifNull: ['$signatureMethod', '$borrowerAcceptance.signatureMethod'],
          },
          smartCaTransactionId: 1,
          smartCaProviderTransactionId: 1,
          smartCaCertificateStatus: 1,
          documentHash: 1,
          documentSizeBytes: 1,
          canViewSignedPdf: {
            $and: [
              { $eq: ['$status', 'ACTIVE'] },
              {
                $or: [
                  {
                    $and: [
                      { $eq: ['$scope', 'APPLICATION'] },
                      { $ne: [{ $ifNull: ['$signedAt', null] }, null] },
                      {
                        $or: [
                          {
                            $and: [
                              { $eq: ['$signatureMethod', 'HANDWRITTEN'] },
                              { $ne: [{ $ifNull: ['$signatureObjectKey', ''] }, ''] },
                            ],
                          },
                          {
                            $and: [
                              { $eq: ['$signatureMethod', 'SMART_CA'] },
                              { $ne: [{ $ifNull: ['$smartCaTransactionId', ''] }, ''] },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                  {
                    $and: [
                      { $eq: ['$scope', 'FUNDED'] },
                      { $ne: [{ $ifNull: ['$finalizedAt', '$signedAt', null] }, null] },
                      { $ne: [{ $ifNull: ['$documentObjectKey', ''] }, ''] },
                      { $eq: ['$documentMimeType', 'application/pdf'] },
                    ],
                  },
                ],
              },
            ],
          },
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
        this.contracts.countDocuments({
          $and: [
            match,
            { status: 'ACTIVE' },
            {
              $or: [
                { signedAt: { $ne: null } },
                { scope: 'FUNDED', finalizedAt: { $ne: null } },
              ],
            },
          ],
        }).exec(),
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

  /** Read-only compatibility endpoint for finalized funded agreements. */
  async getByLoan(userId: string, loanId: string) {
    const contract = await this.contracts
      .findOne({
        userId,
        loanId,
        type: 'LOAN',
        scope: 'FUNDED',
        status: 'ACTIVE',
      })
      .sort({ createdAt: -1 })
      .exec();
    if (!contract) throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    return toFundedContractResponse(contract);
  }

  async getFinalContractForInvestor(investorId: string, loanId: string) {
    if (!this.investments)
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
    const investment = await this.investments
      .findOne({
        investorId,
        loanId,
        status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED'] },
      })
      .exec();
    if (!investment) throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN);
    if (!investment.investorAcceptanceId || !this.investorAcceptances) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }
    const acceptance = await this.investorAcceptances
      .findOne({
        id: investment.investorAcceptanceId,
        investmentId: investment.id,
        investorId,
        loanId,
        verificationMethod: { $in: ['SMART_OTP', 'AUTO_INVEST_MANDATE'] },
      })
      .exec();
    if (!acceptance) throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    const contract = await this.contracts
      .findOne({ loanId, type: 'LOAN', scope: 'FUNDED', status: 'ACTIVE' })
      .exec();
    if (!contract) throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    if (
      !(contract.investorAcceptanceIds ?? []).includes(
        investment.investorAcceptanceId,
      )
    ) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }
    return toFundedContractResponse(contract);
  }

  async streamFinalContractForBorrower(userId: string, loanId: string) {
    const contract = await this.findFinalContractForBorrower(userId, loanId);
    return this.streamFinalContract(contract);
  }

  async streamFinalContractForInvestor(investorId: string, loanId: string) {
    await this.getFinalContractForInvestor(investorId, loanId);
    const contract = await this.contracts
      .findOne({ loanId, type: 'LOAN', scope: 'FUNDED', status: 'ACTIVE' })
      .exec();
    if (!contract) throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    return this.streamFinalContract(contract);
  }

  private async findFinalContractForBorrower(userId: string, loanId: string) {
    const loan = await this.loans
      .findOne({ id: loanId, borrowerId: userId })
      .exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    const contract = await this.contracts
      .findOne({
        loanId,
        userId,
        type: 'LOAN',
        scope: 'FUNDED',
        status: 'ACTIVE',
      })
      .exec();
    if (!contract) throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    return contract;
  }

  async readSignedContractForStaff(id: string) {
    const contract = await this.contracts.findOne({ id }).exec();
    if (!contract) throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    if (contract.status !== 'ACTIVE') {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
    if (contract.scope === 'FUNDED' && (contract.finalizedAt || contract.signedAt)) {
      return (await this.streamFinalContract(contract)).body;
    }
    if (contract.scope !== 'APPLICATION' || !contract.signedAt) {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
    if (contract.signatureMethod === 'SMART_CA' && contract.smartCaTransactionId) {
      const transaction = await this.smartCaTransactions.findOne({
        id: contract.smartCaTransactionId,
        contractId: contract.id,
        contractVersion: contract.version,
        contractHash: contract.documentHash,
        status: 'SIGNED',
      }).exec();
      if (!transaction) throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
      this.assertSmartCaEvidencePolicy(transaction);
      if (transaction.provider !== 'VNPT_SMART_CA_MOCK') {
        const signedKey = transaction.signedDocumentObjectKey;
        if (!signedKey) throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
        const stored = await this.storage.readLoanContractObject(signedKey);
        const body = Buffer.from(stored.body);
        if (stored.contentType !== 'application/pdf' ||
            body.length !== transaction.signedDocumentSizeBytes ||
            sha256ContractPdf(body) !== transaction.signedDocumentHash) {
          throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
        }
        return body;
      }
    } else if (!contract.signatureObjectKey || contract.signatureMethod !== 'HANDWRITTEN') {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
    return renderLoanApplicationContractPdf(await this.buildApplicationSignedDocumentData(contract));
  }

  private async streamFinalContract(contract: Contract) {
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

  async ensureLoanApplicationContract(
    userId: string,
    loanId: string,
  ): Promise<ApplicationContractResponse> {
    const { identity, loan, terms, documentContext } =
      await this.loadApplicationContext(userId, loanId);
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
    // unsigned dossiers regenerate under the new layout. An ACTIVE record is
    // reusable only when its signature evidence is complete and hash-bound.
    const latestHasValidSignature = Boolean(
      latest?.status === 'ACTIVE' &&
      latest.signedAt &&
      latest.signedContractHash &&
      latest.signedContractHash === latest.documentHash &&
      latest.signedContractVersion === latest.version,
    );
    if (
      latest &&
      ((latest.materialHash === materialHash && latest.status !== 'ACTIVE') ||
        latestHasValidSignature)
    ) {
      if (latestHasValidSignature) {
        const projection = await this.transactions.runInTransaction(
          async (session) => {
            await this.projectApplicationContract(loan, latest, session);
            return this.loanService.commitApplicationSubmissionAfterSignature(
              userId,
              loan.id,
              latest,
              session,
            );
          },
        );
        await this.loanService.finalizeApplicationSubmissionAfterSignature(
          loan.id,
          userId,
          projection.transitioned,
        );
      } else {
        await this.projectApplicationContract(loan, latest);
      }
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
    if (contract.status === 'ACTIVE') {
      // The stored object is the immutable pre-sign offer. Compose the
      // signed representation from the persisted evidence so the viewer can
      // never label an unsigned cached PDF as signed.
      const signedPdf = renderLoanApplicationContractPdf(
        await this.buildApplicationSignedDocumentData(contract),
      );
      return {
        body: signedPdf,
        contentType: 'application/pdf',
        contractId: contract.id,
        contractVersion: contract.version,
      };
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

  async createSmartCaSigningTransaction(
    userId: string,
    loanId: string,
    contractId?: string,
    credentialId?: string,
  ) {
    const loan = await this.findOwnedLoan(userId, loanId);
    if ((loan.status !== 'APPLICATION' || !['DRAFT', 'SIGNATURE', 'RECEIVED'].includes(loan.applicationStep ?? '')))
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
    if (contractId && loan.currentApplicationContractId !== contractId) {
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
        status: { $in: ['CREATED', 'PENDING_USER_CONFIRMATION'] },
      })
      .sort({ createdAt: -1 })
      .exec();
    if (existing && existing.expiresAt > new Date()) {
      return this.toSmartCaTransactionResponse(existing);
    }

    if (!contract.documentObjectKey || contract.documentMimeType !== 'application/pdf') {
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
        if (concurrent) return this.toSmartCaTransactionResponse(concurrent);
      }
      throw error;
    }

    let providerTransaction;
    try {
      providerTransaction = await this.smartCaProvider.createSigningTransaction({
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
      });
    } catch (error) {
      await this.smartCaTransactions.updateOne(
        { id: reservation.id, status: 'CREATED' },
        { $set: { completedAt: new Date(), failureCode: 'PROVIDER_CREATE_FAILED', status: 'FAILED' } },
      ).exec();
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
            credentialId: providerTransaction.credentialId ?? selectedCredential?.credentialId ?? null,
            environment: providerTransaction.environment,
            expiresAt: providerTransaction.expiresAt,
            provider: providerTransaction.provider,
            providerStatus: providerTransaction.providerStatus ?? null,
            providerStatusDescription: providerTransaction.providerStatusDescription ?? null,
            providerTransactionId: providerTransaction.providerTransactionId,
            signatureValueReference: providerTransaction.signatureValueReference ?? null,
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
    return this.toSmartCaTransactionResponse(transaction);
  }

  async checkSmartCaCertificate(
    userId: string,
    loanId: string,
    citizenId: string,
  ) {
    await this.findOwnedLoan(userId, loanId);
    const profile = await this.ekycProfiles
      .findOne({ userId, status: 'APPROVED' })
      .select('+citizenIdHash')
      .exec();
    if (
      !profile?.citizenIdHash ||
      createHash('sha256').update(citizenId).digest('hex') !== profile.citizenIdHash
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
    const loan = await this.findOwnedLoan(userId, loanId);
    const contract = await this.findCurrentApplicationContract(loan);
    const transaction = await this.findOwnedSmartCaTransaction(
      userId,
      loanId,
      transactionId,
    );
    this.assertSmartCaContractBinding(transaction, loan, contract);
    await this.expireSmartCaTransaction(transaction);
    const reconciled = await this.pollSmartCaTransaction(transaction);
    await this.verifyStoredSmartCaDocument(reconciled);
    return this.toSmartCaTransactionResponse(reconciled);
  }

  async getCurrentSmartCaSigningTransaction(userId: string, loanId: string) {
    const loan = await this.findOwnedLoan(userId, loanId);
    const contract = await this.findCurrentApplicationContract(loan);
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
    this.assertSmartCaContractBinding(transaction, loan, contract);
    await this.expireSmartCaTransaction(transaction);
    const reconciled = await this.pollSmartCaTransaction(transaction);
    await this.verifyStoredSmartCaDocument(reconciled);
    return this.toSmartCaTransactionResponse(reconciled);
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
    const loan = await this.findOwnedLoan(userId, loanId);
    if ((loan.status !== 'APPLICATION' || !['DRAFT', 'SIGNATURE', 'RECEIVED'].includes(loan.applicationStep ?? '')))
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
    const contract = await this.findCurrentApplicationContract(loan);
    const transaction = await this.findOwnedSmartCaTransaction(
      userId,
      loanId,
      transactionId,
    );
    this.assertSmartCaContractBinding(transaction, loan, contract);
    await this.expireSmartCaTransaction(transaction);
    if (transaction.status === 'SIGNED') {
      const committed = await this.persistSmartCaSignature(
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
      return this.toSmartCaTransactionResponse(transaction);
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

    const committed = await this.persistSmartCaSignature(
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
    return this.toSmartCaTransactionResponse(transaction);
  }

  async getLoanApplicationReview(userId: string, loanId: string) {
    const loan = await this.findOwnedLoan(userId, loanId);
    let currentContract = await this.contracts
      .findOne({
        id: loan.currentApplicationContractId,
        loanId: loan.id,
        scope: 'APPLICATION',
        type: 'LOAN',
      })
      .exec();

    if (!currentContract) {
      const canRecover =
        loan.status === 'APPLICATION' && ['DRAFT', 'SIGNATURE', 'RECEIVED'].includes(loan.applicationStep ?? '') &&
        loan.applicationSignatureStatus !== 'SIGNED';
      if (!canRecover) {
        throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
      }

      // Review is also an entry point for legacy/partially persisted
      // applications. Reuse the canonical, idempotent generator instead of
      // turning a recoverable missing contract into a 404.
      await this.ensureLoanApplicationContract(userId, loanId);
      const repairedLoan = await this.findOwnedLoan(userId, loanId);
      currentContract = await this.contracts
        .findOne({
          id: repairedLoan.currentApplicationContractId,
          loanId: repairedLoan.id,
          scope: 'APPLICATION',
          type: 'LOAN',
        })
        .exec();
      if (!currentContract) {
        throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
      }
    }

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

  private async assertInvestorApplicationAccess(
    investorId: string,
    loanId: string,
  ): Promise<void> {
    const loan = await this.loans
      .findOne({ id: loanId })
      .select('id borrowerId status currentApplicationContractId')
      .lean()
      .exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (loan.borrowerId === investorId) {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN);
    }
    if (loan.status !== 'FUNDING' || !loan.fundingStartedAt) {
      throw new AppException(ErrorCode.INVESTMENT_NOT_OPEN);
    }

    const offer = await this.contracts
      .findOne({
        id: loan.currentApplicationContractId,
        loanId,
        scope: 'APPLICATION',
        type: 'LOAN',
        status: 'ACTIVE',
      })
      .select('id signedAt signedContractHash signedContractVersion documentHash version')
      .lean()
      .exec();
    if (
      !offer ||
      !offer.signedAt ||
      !offer.signedContractHash ||
      offer.signedContractHash !== offer.documentHash ||
      offer.signedContractVersion !== offer.version
    ) {
      throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
    }
  }

  async getInvestorLoanApplicationReview(
    investorUserId: string,
    loanId: string,
  ) {
    await this.assertInvestorApplicationAccess(investorUserId, loanId);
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
        fullName: String(identity.fullName ?? ''),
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
    investorUserId: string,
    loanId: string,
  ): Promise<ApplicationContractResponse> {
    await this.assertInvestorApplicationAccess(investorUserId, loanId);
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
    investorUserId: string,
    loanId: string,
  ) {
    await this.assertInvestorApplicationAccess(investorUserId, loanId);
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
    if (contract.status === 'ACTIVE') {
      const signedPdf = renderLoanApplicationContractPdf(
        await this.buildApplicationSignedDocumentData(contract),
      );
      return {
        body: signedPdf,
        contentType: 'application/pdf',
        contractId: contract.id,
        contractVersion: contract.version,
      };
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

  async createInvestorSmartCaSigningTransaction(
    investorId: string,
    loanId: string,
    contractId?: string,
    credentialId?: string,
  ) {
    await this.assertInvestorApplicationAccess(investorId, loanId);
    const loan = await this.findLoanById(loanId);
    if (!['FUNDING'].includes(loan.status)) {
      throw new AppException(ErrorCode.INVESTMENT_NOT_OPEN, {
        message: 'Loan is not open for funding (must be FUNDING)',
      });
    }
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
    if (contractId && contract.id !== contractId) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
    }

    const usedTransactions = this.investorAcceptances
      ? await this.investorAcceptances
          .find({
            investorId,
            loanId: loan.id,
            $or: [
              { smartCaTransactionId: { $ne: null } },
              { smartCaProviderTransactionId: { $ne: null } },
            ],
          })
          .select('smartCaTransactionId smartCaProviderTransactionId')
          .lean()
          .exec()
      : [];
    const usedIds = new Set<string>();
    for (const item of usedTransactions) {
      if (item.smartCaTransactionId) usedIds.add(item.smartCaTransactionId);
      if (item.smartCaProviderTransactionId) usedIds.add(item.smartCaProviderTransactionId);
    }

    const existing = await this.smartCaTransactions
      .findOne({
        borrowerId: investorId,
        contractHash: contract.documentHash,
        contractId: contract.id,
        contractVersion: contract.version,
        loanId: loan.id,
        ...(usedIds.size > 0
          ? {
              id: { $nin: Array.from(usedIds) },
              refTranId: { $nin: Array.from(usedIds) },
            }
          : {}),
        status: { $in: ['CREATED', 'PENDING_USER_CONFIRMATION'] },
      })
      .sort({ createdAt: -1 })
      .exec();
    if (existing && existing.expiresAt > new Date()) {
      return this.toSmartCaTransactionResponse(existing);
    }

    if (!contract.documentObjectKey || contract.documentMimeType !== 'application/pdf') {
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
      : await this.smartCaAccount.selectCredential(investorId, credentialId);
    const accessToken = isMock
      ? undefined
      : await this.smartCaOAuth.getAccessToken(investorId);
    const refTranId = `inv-loan-${randomUUID()}`;
    const configuredTimeout = Number(
      this.config.get('integrations.smartCaTransactionTimeoutMs'),
    );
    const reservationExpiresAt = new Date(
      Date.now() +
        (Number.isFinite(configuredTimeout) && configuredTimeout > 0
          ? configuredTimeout
          : 300_000),
    );

    const investorUser = await this.users
      .findOne({ id: investorId })
      .select('fullName')
      .lean()
      .exec();
    const signerName = investorUser?.fullName || investorId;

    let reservation: SmartCaSigningTransaction;
    try {
      reservation = await this.smartCaTransactions.create({
        action: 'INVESTMENT_SIGN',
        borrowerId: investorId,
        certificateEnvironment: this.smartCaProvider.environment,
        contractHash: contract.documentHash,
        contractId: contract.id,
        contractVersion: contract.version,
        credentialId: selectedCredential?.credentialId ?? credentialId ?? null,
        environment: this.smartCaProvider.environment,
        expiresAt: reservationExpiresAt,
        loanId: loan.id,
        provider: this.smartCaProvider.name,
        refTranId,
        status: 'CREATED',
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: number }).code === 11000
      ) {
        const race = await this.smartCaTransactions
          .findOne({
            borrowerId: investorId,
            contractHash: contract.documentHash,
            contractId: contract.id,
            contractVersion: contract.version,
            loanId: loan.id,
            status: { $in: ['CREATED', 'PENDING_USER_CONFIRMATION'] },
          })
          .sort({ createdAt: -1 })
          .exec();
        if (race) return this.toSmartCaTransactionResponse(race);
      }
      throw error;
    }

    let providerResult;
    try {
      providerResult = await this.smartCaProvider.createSigningTransaction({
        action: 'INVESTMENT_SIGN',
        accessToken,
        borrowerId: investorId,
        contractHash: contract.documentHash,
        contractId: contract.id,
        contractVersion: contract.version,
        credentialId: reservation.credentialId ?? undefined,
        description: `Ký hợp đồng đầu tư khoản vay ${loan.id}`,
        documents: [
          {
            dataBase64: pdf.toString('base64'),
            name: `investment-contract-${loan.id}.pdf`,
          },
        ],
        loanId: loan.id,
        notifyUrl: this.config.get<string>('integrations.smartCaNotifyUrl'),
        refTranId,
      });
    } catch (error) {
      await this.smartCaTransactions
        .updateOne(
          { id: reservation.id },
          {
            $set: {
              completedAt: new Date(),
              failureCode: 'PROVIDER_TRANSACTION_FAILED',
              providerStatusDescription:
                error instanceof Error ? error.message : 'PROVIDER_FAILED',
              status: 'FAILED',
            },
          },
        )
        .exec();
      throw error;
    }

    const updated = await this.smartCaTransactions
      .findOneAndUpdate(
        { id: reservation.id },
        {
          $set: {
            certificateEnvironment: providerResult.certificateEnvironment,
            certificateIssuer: providerResult.certificateIssuer ?? null,
            certificateSerial: providerResult.certificateSerial ?? null,
            certificateStatus: providerResult.certificateStatus ?? null,
            certificateSubject: providerResult.certificateSubject ?? null,
            credentialId:
              providerResult.credentialId ?? reservation.credentialId,
            expiresAt: providerResult.expiresAt ?? reservation.expiresAt,
            providerStatus: providerResult.providerStatus ?? null,
            providerStatusDescription:
              providerResult.providerStatusDescription ?? null,
            providerTransactionId: providerResult.providerTransactionId,
            status: providerResult.status,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) throw new AppException(ErrorCode.SMART_CA_TRANSACTION_FAILED);
    await this.auditLogs.create({
      action: 'SMART_CA_TRANSACTION_CREATED',
      actorUserId: investorId,
      correlationId: loan.id,
      metadata: {
        credentialId: updated.credentialId,
        provider: updated.provider,
        providerTransactionId: updated.providerTransactionId,
      },
      result: 'SUCCESS',
      targetId: updated.id,
      targetType: 'SMART_CA_TRANSACTION',
    });
    return this.toSmartCaTransactionResponse(updated);
  }

  async getInvestorSmartCaSigningTransaction(
    investorId: string,
    loanId: string,
    transactionId: string,
  ) {
    await this.assertInvestorApplicationAccess(investorId, loanId);
    const transaction = await this.findOwnedSmartCaTransaction(
      investorId,
      loanId,
      transactionId,
    );
    await this.expireSmartCaTransaction(transaction);
    const reconciled = await this.pollSmartCaTransaction(transaction);
    await this.verifyStoredSmartCaDocument(reconciled);
    return this.toSmartCaTransactionResponse(reconciled);
  }

  async getCurrentInvestorSmartCaSigningTransaction(
    investorId: string,
    loanId: string,
  ) {
    await this.assertInvestorApplicationAccess(investorId, loanId);
    const loan = await this.findLoanById(loanId);
    const contract = loan.currentApplicationContractId
      ? await this.contracts
          .findOne({ id: loan.currentApplicationContractId })
          .exec()
      : null;
    const usedTransactions = this.investorAcceptances
      ? await this.investorAcceptances
          .find({
            investorId,
            loanId: loan.id,
            $or: [
              { smartCaTransactionId: { $ne: null } },
              { smartCaProviderTransactionId: { $ne: null } },
            ],
          })
          .select('smartCaTransactionId smartCaProviderTransactionId')
          .lean()
          .exec()
      : [];
    const usedIds = new Set<string>();
    for (const item of usedTransactions) {
      if (item.smartCaTransactionId) usedIds.add(item.smartCaTransactionId);
      if (item.smartCaProviderTransactionId) usedIds.add(item.smartCaProviderTransactionId);
    }

    const transaction = await this.smartCaTransactions
      .findOne({
        borrowerId: investorId,
        loanId: loan.id,
        ...(contract ? { contractId: contract.id } : {}),
        ...(usedIds.size > 0
          ? {
              id: { $nin: Array.from(usedIds) },
              refTranId: { $nin: Array.from(usedIds) },
            }
          : {}),
        status: {
          $in: ['CREATED', 'PENDING_USER_CONFIRMATION', 'SIGNED'],
        },
      })
      .sort({ createdAt: -1 })
      .exec();
    if (!transaction) return null;
    await this.expireSmartCaTransaction(transaction);
    const reconciled = await this.pollSmartCaTransaction(transaction);
    await this.verifyStoredSmartCaDocument(reconciled);
    return this.toSmartCaTransactionResponse(reconciled);
  }

  async confirmInvestorSmartCaSigningTransaction(
    investorId: string,
    loanId: string,
    transactionId: string,
  ) {
    if (this.config.get<string>('integrations.smartCaProvider') !== 'mock') {
      throw new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE);
    }
    await this.assertInvestorApplicationAccess(investorId, loanId);
    const transaction = await this.findOwnedSmartCaTransaction(
      investorId,
      loanId,
      transactionId,
    );
    await this.expireSmartCaTransaction(transaction);
    const updated = await this.smartCaTransactions
      .findOneAndUpdate(
        { id: transaction.id, status: { $ne: 'SIGNED' } },
        {
          $set: {
            status: 'SIGNED',
            providerStatus: 1,
            providerStatusDescription: 'SUCCESS',
            certificateStatus: 'PROVIDER_ISSUED',
            signedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    return this.toSmartCaTransactionResponse(updated ?? transaction);
  }

  async validateInvestorSmartCaTransactionForInvestment(
    investorId: string,
    loanId: string,
    contractId: string,
    transactionId: string,
  ): Promise<SmartCaSigningTransaction> {
    const transaction = await this.findOwnedSmartCaTransaction(
      investorId,
      loanId,
      transactionId,
    );
    if (transaction.contractId !== contractId) {
      throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
    }
    await this.expireSmartCaTransaction(transaction);
    if (transaction.status === 'EXPIRED') {
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_EXPIRED);
    }
    if (transaction.status !== 'SIGNED') {
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_SIGNED);
    }
    if (this.investorAcceptances) {
      const alreadyUsed = await this.investorAcceptances
        .findOne({
          $or: [
            { smartCaTransactionId: transaction.id },
            { smartCaTransactionId: transaction.refTranId },
            ...(transaction.providerTransactionId
              ? [{ smartCaProviderTransactionId: transaction.providerTransactionId }]
              : []),
          ],
        })
        .exec();
      if (alreadyUsed) {
        throw new AppException(ErrorCode.SMART_CA_TRANSACTION_EXPIRED, {
          message: 'SmartCA signing transaction has already been used',
        });
      }
    }
    return transaction;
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
    if ((loan.status !== 'APPLICATION' || !['DRAFT', 'SIGNATURE', 'RECEIVED'].includes(loan.applicationStep ?? '')))
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
    if (loan.currentApplicationContractId !== contractId) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
    }
    const contract = await this.findCurrentApplicationContract(loan);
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
          await this.projectApplicationContract(loan, contract, session);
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
      if (!transaction.providerTransactionId)
        throw new AppException(ErrorCode.SMART_CA_TRANSACTION_FAILED);
      this.assertSmartCaEvidencePolicy(transaction);
      selectedSmartCaTransaction = transaction;
      smartCaTransactionId = transaction.id;
      smartCaProviderTransactionId = transaction.providerTransactionId;
      smartCaCertificateStatus = transaction.certificateStatus;
    } else {
      throw new AppException(ErrorCode.SIGNATURE_METHOD_INVALID);
    }

    const signedAt = new Date();
    const committed = await this.transactions.runInTransaction(async (session) => {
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
      await this.projectApplicationContract(loan, signed, session);
      const projection =
        await this.loanService.commitApplicationSubmissionAfterSignature(
          userId,
          loan.id,
          signed,
          session,
        );
      return { signed, transitioned: projection.transitioned };
    });
    if (!committed) {
      const refreshed = await this.findCurrentApplicationContract(loan);
      if (refreshed.status !== 'ACTIVE') {
        throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
      }
      const projection = await this.transactions.runInTransaction(
        async (session) => {
          await this.projectApplicationContract(loan, refreshed, session);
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
      return this.toApplicationResponse(refreshed);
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
    return this.toApplicationResponse(signed);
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
    const signatureHash = createHash('sha256').update(signatureBody).digest('hex');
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
    await this.storage.deleteLoanContractSignature(objectKey).catch(() => undefined);
  }

  /**
   * Explicitly finalizes the funded agreement. The borrower has already
   * signed the application offer; this command never creates a second
   * borrower-signature requirement.
   */
  async createForLoan(userId: string, loanId: string) {
    const requested = await this.loans.findOne({ id: loanId }).exec();
    if (!requested) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (requested.borrowerId !== userId) {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN);
    }
    if (requested.status !== 'FUNDED') {
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    }
    if (requested.fundedAmount.toString() !== requested.amount.toString()) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }

    const existing = await this.contracts
      .findOne({ loanId, type: 'LOAN', scope: 'FUNDED' })
      .sort({ version: -1, createdAt: -1 })
      .exec();
    if (existing?.status === 'ACTIVE')
      return toFundedContractResponse(existing);

    if (!this.investments || !this.investorAcceptances) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
    }

    const offer = await this.contracts
      .findOne({
        id: requested.currentApplicationContractId,
        loanId,
        scope: 'APPLICATION',
        type: 'LOAN',
        status: 'ACTIVE',
        userId,
      })
      .exec();
    if (
      !offer ||
      !offer.signedAt ||
      !offer.signedContractHash ||
      offer.signedContractHash !== offer.documentHash ||
      offer.signedContractVersion !== offer.version
    ) {
      throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
    }

    const investments = await this.investments
      .find({ loanId, status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED'] } })
      .sort({ createdAt: 1, id: 1 })
      .exec();
    const investedMinor = investments.reduce(
      (total, investment) => total + decimalToScaledInteger(investment.amount),
      0n,
    );
    if (investedMinor !== decimalToScaledInteger(requested.fundedAmount)) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED, {
        message:
          'Confirmed investments do not reconcile to the funded loan amount.',
      });
    }
    const investmentIds = investments.map((investment) => investment.id);
    const acceptances = investmentIds.length
      ? await this.investorAcceptances
          .find({ loanId, investmentId: { $in: investmentIds } })
          .sort({ acceptedAt: 1, id: 1 })
          .exec()
      : [];
    const acceptanceByInvestment = new Map(
      acceptances.map((acceptance) => [acceptance.investmentId, acceptance]),
    );
    if (
      acceptances.length !== investments.length ||
      investments.some((investment) => {
        const acceptance = acceptanceByInvestment.get(investment.id);
        if (
          !acceptance ||
          investment.investorAcceptanceId !== acceptance.id ||
          acceptance.loanOfferId !== offer.id ||
          acceptance.loanOfferVersion !== offer.version ||
          acceptance.loanOfferHash !== offer.documentHash ||
          acceptance.investorId !== investment.investorId ||
          acceptance.amount.toString() !== investment.amount.toString()
        ) {
          return true;
        }

        const isAutoInvest = investment.origin === 'AUTO_INVEST';
        const expectedVerification = isAutoInvest
          ? 'AUTO_INVEST_MANDATE'
          : 'SMART_OTP';

        if (acceptance.verificationMethod !== expectedVerification) {
          return true;
        }

        if (
          !isAutoInvest &&
          (!['HANDWRITTEN', 'SMART_CA'].includes(acceptance.signatureMethod) ||
            (acceptance.signatureMethod === 'HANDWRITTEN' &&
              (!acceptance.signatureHash || !acceptance.signatureObjectKey)) ||
            (acceptance.signatureMethod === 'SMART_CA' && !acceptance.signatureHash))
        ) {
          return true;
        }

        return (
          !acceptance.signedAt ||
          acceptance.acceptanceHash !==
            this.investorAcceptanceHash(
              investment,
              offer,
              acceptance.acceptedAt,
              acceptance.signatureHash ?? undefined,
            )
        );
      })
    ) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED, {
        message:
          'Every confirmed investment must have matching offer acceptance evidence.',
      });
    }

    const users = await this.users
      .find({
        id: [
          ...new Set(investments.map((investment) => investment.investorId)),
        ],
      })
      .select('id fullName')
      .lean()
      .exec();
    const names = new Map(
      users.map((investor) => [investor.id, investor.fullName]),
    );
    const finalizedAt = new Date();
    const finalContractId = existing?.id ?? randomUUID();
    const lenderSnapshot = investments.map((investment) => {
      const acceptance = acceptanceByInvestment.get(investment.id)!;
      return {
        acceptanceId: acceptance.id,
        investmentId: investment.id,
        investorId: investment.investorId,
        displayName: names.get(investment.investorId) ?? investment.investorId,
        amount: decimalToSafeNumber(investment.amount),
        currency: requested.currency ?? 'VND',
        acceptedAt: acceptance.acceptedAt,
        verificationMethod: acceptance.verificationMethod,
        verificationReference: acceptance.verificationReference,
        signatureMethod: acceptance.signatureMethod ?? null,
        signatureHash: acceptance.signatureHash ?? null,
        signatureObjectKey: acceptance.signatureObjectKey ?? null,
      };
    });
    const borrowerAcceptance = {
      signatureId: offer.id,
      sourceDocumentId: offer.id,
      sourceDocumentVersion: offer.version,
      sourceDocumentHash: offer.documentHash,
      signedAt: offer.signedAt,
      verificationMethod:
        offer.signatureMethod === 'SMART_CA'
          ? 'SMART_CA'
          : 'ELECTRONIC_CONFIRMATION',
      verificationReference:
        offer.smartCaProviderTransactionId ??
        offer.smartCaTransactionId ??
        offer.id,
      signatureMethod: offer.signatureMethod,
      signatureHash: offer.signatureHash,
      signatureObjectKey: offer.signatureObjectKey,
    };
    const documentData = await this.buildFinalAgreementDocumentData(
      requested,
      offer,
      borrowerAcceptance,
      lenderSnapshot,
      finalizedAt,
      finalContractId,
    );
    const pdf = renderLoanApplicationContractPdf(documentData);
    const documentHash = sha256ContractPdf(pdf);
    const objectKey = `loans/${loanId}/contracts/final/v1/${documentHash}.pdf`;
    const stored = await this.storage.uploadLoanContractPdf({
      body: pdf,
      documentHash,
      loanId,
      objectKey,
      version: 1,
    });

    const finalSnapshot = {
      borrowerAcceptance,
      documentHash,
      documentObjectKey: stored.objectKey,
      documentMimeType: stored.contentType,
      documentSizeBytes: stored.fileSize,
      finalizedAt,
      investorAcceptanceIds: acceptances.map((acceptance) => acceptance.id),
      investorAcceptancesSnapshot: lenderSnapshot,
      status: 'ACTIVE' as const,
    };
    return this.transactions
      .runInTransaction(async (session) => {
        const current = await this.contracts
          .findOne({ loanId, type: 'LOAN', scope: 'FUNDED' })
          .session(session)
          .exec();
        if (current?.status === 'ACTIVE')
          return toFundedContractResponse(current);

        const contract =
          current ??
          new this.contracts({
            id: finalContractId,
            loanId,
            scope: 'FUNDED',
            type: 'LOAN',
            userId,
            version: 1,
          });
        Object.assign(contract, {
          ...finalSnapshot,
          identitySnapshot: offer.identitySnapshot,
          termsSnapshot: offer.termsSnapshot,
          userId,
        });
        await contract.save({ session });
        await this.auditLogs.create(
          [
            {
              action: 'FINAL_LOAN_AGREEMENT_FINALIZED',
              actorUserId: userId,
              metadata: {
                documentHash,
                investorAcceptanceIds: finalSnapshot.investorAcceptanceIds,
                loanId,
                sourceApplicationContractId: offer.id,
                sourceApplicationContractVersion: offer.version,
              },
              result: 'SUCCESS',
              targetId: contract.id,
              targetType: 'CONTRACT',
            },
          ],
          { session },
        );
        return toFundedContractResponse(contract);
      })
      .catch(async (error: unknown) => {
        if ((error as { code?: unknown })?.code === 11000) {
          const concurrent = await this.contracts
            .findOne({
              loanId,
              type: 'LOAN',
              scope: 'FUNDED',
              status: 'ACTIVE',
            })
            .exec();
          if (concurrent) return toFundedContractResponse(concurrent);
        }
        throw error;
      });
  }

  /**
   * Legacy migration endpoint. New funding never creates a PENDING funded
   * contract, so the new borrower UI cannot reach this second-signature path.
   */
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
    if (contract.status === 'ACTIVE')
      return toFundedContractResponse(contract);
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
        return toFundedContractResponse(refreshed);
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
        'Funded loan orchestration deferred for [redacted]: [redacted]',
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
    return toFundedContractResponse(signed);
  }

  private async buildFinalAgreementDocumentData(
    loan: Loan,
    offer: Contract,
    borrowerAcceptance: NonNullable<Contract['borrowerAcceptance']>,
    lenders: Array<{
      acceptanceId: string;
      investmentId: string;
      investorId: string;
      displayName: string;
      amount: number;
      currency: string;
      acceptedAt: Date;
      verificationMethod: string;
      verificationReference: string | null;
      signatureMethod?: 'HANDWRITTEN' | 'SMART_CA' | null;
      signatureHash?: string | null;
      signatureObjectKey?: string | null;
    }>,
    finalizedAt: Date,
    finalContractId: string,
  ): Promise<LoanApplicationDocumentData> {
    const terms = (offer.termsSnapshot ?? {}) as Record<string, any>;
    const identity = (offer.identitySnapshot ?? {}) as Record<string, any>;
    const schedule = Array.isArray(terms.repaymentSchedule)
      ? terms.repaymentSchedule
      : [];
    const amount = Number(terms.amount ?? decimalToSafeNumber(loan.amount));
    const platformFee = Number(terms.platformFee ?? 0);
    const totalInterest = Number(terms.totalInterest ?? 0);
    const totalRepayment = Number(
      terms.totalRepayment ?? amount + totalInterest + platformFee,
    );
    return {
      contractId: finalContractId,
      loanId: loan.id,
      version: 1,
      // The final agreement is generated at finalization time. The borrower
      // offer timestamp remains available through borrowerAcceptance.
      generatedAt: finalizedAt,
      borrower: {
        borrowerId: loan.borrowerId,
        fullName: String(identity.fullName ?? ''),
        dateOfBirth: iso(identity.dateOfBirth),
        citizenIdMasked: identity.citizenIdMasked ?? null,
        phoneNumber: identity.phoneNumber ?? null,
        email: null,
        address: identity.permanentAddress ?? null,
        ekycStatus: null,
      },
      loan: {
        productId: Number(terms.loanProductId ?? loan.loanProductId),
        productName: null,
        productShortName: null,
        purposeCategory: null,
        purpose: String(terms.purpose ?? loan.purpose ?? ''),
        amount,
        currency: String(terms.currency ?? loan.currency ?? 'VND'),
        termMonths: Number(terms.termMonths ?? loan.termMonths),
        requestedInterestRatePerPeriod:
          loan.acceptedInterestRatePerPeriod == null
            ? null
            : decimalToSafeNumber(loan.acceptedInterestRatePerPeriod),
        annualInterestRate: Number(
          terms.annualInterestRate ??
            decimalToSafeNumber(loan.annualInterestRate),
        ),
        interestCalculationMethod: null,
        amortizationType: null,
        interestType: null,
        expectedDisbursementDate: iso(terms.expectedDisbursementDate),
        installmentCount: schedule.length,
      },
      repaymentSummary: {
        principal: amount,
        earlySettlementPolicy: (terms.earlySettlementPolicy ?? null) as ContractTerms['earlySettlementPolicy'],
        grossPrincipal: Number(terms.grossPrincipal ?? amount),
        netDisbursementAmount: Number(
          terms.netDisbursementAmount ?? amount - platformFee,
        ),
        totalInterest,
        platformFee,
        totalFees: Number(terms.totalFees ?? platformFee),
        totalCost: Number(terms.totalCost ?? totalInterest + platformFee),
        totalRepayment,
      },
      repaymentSchedule: schedule.map(
        (row: Record<string, any>, index: number) => ({
          installmentNumber: Number(row.installmentNumber ?? index + 1),
          dueDate: iso(row.dueDate),
          principal: Number(row.principal ?? 0),
          interest: Number(row.interest ?? 0),
          fee: Number(row.fee ?? 0),
          total: Number(row.total ?? 0),
        }),
      ),
      supportingDocuments: [],
      signature: {
        status: 'ACTIVE',
        method: offer.signatureMethod,
        signatureImage: offer.signatureObjectKey
          ? Buffer.from(
              (await this.storage.readLoanContractSignature(offer.signatureObjectKey)).body,
            )
          : null,
        signer: String(identity.fullName ?? loan.borrowerId),
        signedAt: iso(borrowerAcceptance.signedAt),
        transactionReference: borrowerAcceptance.verificationReference,
        environment: null,
        certificateStatus: offer.smartCaCertificateStatus,
      },
      finalAgreement: {
        finalizedAt: finalizedAt.toISOString(),
        borrowerAcceptance: {
          ...borrowerAcceptance,
          signedAt: borrowerAcceptance.signedAt.toISOString(),
        },
        lenders: await Promise.all(
          lenders.map(async (lender) => ({
            ...lender,
            acceptedAt: lender.acceptedAt.toISOString(),
            signatureImage: lender.signatureObjectKey
              ? Buffer.from(
                  (await this.storage.readLoanContractSignature(
                    lender.signatureObjectKey,
                  )).body,
                )
              : null,
          })),
        ),
      },
      integrity: {
        documentHash: null,
        hashAlgorithm: 'SHA-256',
        previewFingerprint: String(terms.previewFingerprint ?? ''),
      },
    };
  }

  private investorAcceptanceHash(
    investment: Investment,
    offer: Contract,
    acceptedAt: Date,
    signatureHash?: string,
  ): string {
    return createHash('sha256')
      .update(
        JSON.stringify({
          amount: investment.amount.toString(),
          investorId: investment.investorId,
          loanId: investment.loanId,
          loanOfferHash: offer.documentHash,
          loanOfferId: offer.id,
          loanOfferVersion: offer.version,
          investmentId: investment.id,
          acceptedAt: acceptedAt.toISOString(),
          ...(signatureHash ? { signatureHash } : {}),
        }),
      )
      .digest('hex');
  }

  private async buildApplicationSignedDocumentData(
    contract: Contract,
  ): Promise<LoanApplicationDocumentData> {
    const terms = (contract.termsSnapshot ?? {}) as Record<string, any>;
    const identity = (contract.identitySnapshot ?? {}) as Record<string, any>;
    const schedule = Array.isArray(terms.repaymentSchedule)
      ? terms.repaymentSchedule
      : [];
    const amount = Number(terms.amount ?? 0);
    const platformFee = Number(terms.platformFee ?? 0);
    const totalInterest = Number(terms.totalInterest ?? 0);
    return {
      contractId: contract.id,
      loanId: contract.loanId ?? '',
      version: contract.version,
      // The immutable signed representation is dated at the commit point,
      // not when the unsigned offer happened to be generated.
      generatedAt: contract.signedAt ?? contract.generatedAt ?? new Date(),
      borrower: {
        borrowerId: contract.userId,
        fullName: String(identity.fullName ?? contract.userId),
        dateOfBirth: iso(identity.dateOfBirth),
        citizenIdMasked: identity.citizenIdMasked ?? null,
        phoneNumber: identity.phoneNumber ?? null,
        email: null,
        address: identity.permanentAddress ?? null,
        ekycStatus: null,
      },
      loan: {
        productId:
          terms.loanProductId == null ? null : Number(terms.loanProductId),
        productName: null,
        productShortName: null,
        purposeCategory: null,
        purpose: String(terms.purpose ?? ''),
        amount,
        currency: String(terms.currency ?? 'VND'),
        termMonths: Number(terms.termMonths ?? 0),
        requestedInterestRatePerPeriod: null,
        annualInterestRate: Number(terms.annualInterestRate ?? 0),
        interestCalculationMethod: null,
        amortizationType: null,
        interestType: null,
        expectedDisbursementDate: iso(terms.expectedDisbursementDate),
        installmentCount: schedule.length,
      },
      repaymentSummary: {
        earlySettlementPolicy: (terms.earlySettlementPolicy ?? null) as ContractTerms['earlySettlementPolicy'],
        principal: amount,
        grossPrincipal: Number(terms.grossPrincipal ?? amount),
        netDisbursementAmount: Number(
          terms.netDisbursementAmount ?? amount - platformFee,
        ),
        totalInterest,
        platformFee,
        totalFees: Number(terms.totalFees ?? platformFee),
        totalCost: Number(terms.totalCost ?? totalInterest + platformFee),
        totalRepayment: Number(
          terms.totalRepayment ?? amount + totalInterest + platformFee,
        ),
      },
      repaymentSchedule: schedule.map(
        (row: Record<string, any>, index: number) => ({
          installmentNumber: Number(row.installmentNumber ?? index + 1),
          dueDate: iso(row.dueDate),
          principal: Number(row.principal ?? 0),
          interest: Number(row.interest ?? 0),
          fee: Number(row.fee ?? 0),
          total: Number(row.total ?? 0),
        }),
      ),
      supportingDocuments: [],
      signature: {
        status: contract.status === 'ACTIVE' ? 'ACTIVE' : 'PENDING',
        method: contract.signatureMethod,
        signatureImage: contract.signatureObjectKey
          ? Buffer.from(
              (await this.storage.readLoanContractSignature(contract.signatureObjectKey)).body,
            )
          : null,
        signer: contract.signedByUserId ?? null,
        signedAt: iso(contract.signedAt),
        transactionReference:
          contract.smartCaProviderTransactionId ??
          contract.smartCaTransactionId ??
          (contract.signatureMethod ? contract.id : null),
        environment: null,
        certificateStatus: contract.smartCaCertificateStatus,
      },
      integrity: {
        documentHash: contract.documentHash,
        hashAlgorithm: 'SHA-256',
        previewFingerprint:
          contract.previewFingerprint ?? String(terms.previewFingerprint ?? ''),
      },
    };
  }

  private async loadApplicationContext(userId: string, loanId: string) {
    const loan = await this.findOwnedLoan(userId, loanId);
    if ((loan.status !== 'APPLICATION' || !['DRAFT', 'SIGNATURE', 'RECEIVED'].includes(loan.applicationStep ?? '')))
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
      if (loan.status !== 'APPLICATION' || loan.applicationStep !== 'DRAFT') {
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
              status: 'APPLICATION',
              applicationStep: { $in: ['DRAFT', 'SIGNATURE', 'RECEIVED'] },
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
      grossPrincipal: Number(data.grossPrincipal ?? loan.amount.toString()),
      netDisbursementAmount: Number(
        data.netDisbursementAmount ?? decimalToSafeNumber(loan.amount) - Number(data.platformFee ?? 0),
      ),
      currency: String(data.currency ?? loan.currency ?? 'VND'),
      expectedDisbursementDate: iso(loan.expectedDisbursementDate),
      platformFee: Number(data.platformFee ?? 0),
      platformFeeSnapshot: (data.platformFeeSnapshot ?? {}) as Record<string, unknown>,
      earlySettlementPolicy: (data.earlySettlementPolicy ?? loan.earlySettlementPolicySnapshot ?? null) as ContractTerms['earlySettlementPolicy'],
      platformFeeBreakdown: (data.platformFeeBreakdown ?? {}) as Record<string, unknown>,
      totalFees: Number(data.totalFees ?? data.platformFee ?? 0),
      totalCost: Number(data.totalCost ?? Number(data.totalInterest ?? 0) + Number(data.platformFee ?? 0)),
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
        earlySettlementPolicy: terms.earlySettlementPolicy,
        grossPrincipal: terms.grossPrincipal,
        netDisbursementAmount: terms.netDisbursementAmount,
        totalInterest: terms.totalInterest,
        platformFee: terms.platformFee,
        totalFees: terms.totalFees,
        totalCost: terms.totalCost,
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

  /**
   * Persists a SmartCA result and the borrower-facing loan projection in one
   * transaction. The provider call has already succeeded before this method
   * is reached, so a retry can safely repair either half of the projection.
   */
  private async persistSmartCaSignature(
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
                smartCaProviderTransactionId:
                  transaction.providerTransactionId,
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
      await this.projectApplicationContract(loan, signed, session);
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

  private async projectApplicationContract(
    loan: Loan,
    contract: Contract,
    session?: TransactionClient,
  ) {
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
        session ? { session } : undefined,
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

  private assertSmartCaEvidencePolicy(
    transaction: SmartCaSigningTransaction,
  ): void {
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

  private pollSmartCaTransaction(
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
            providerStatusDescription:
              result.providerStatusDescription ?? null,
            reconciliationRequiredAt:
              result.status === 'SIGNED' ? polledAt : null,
            reconciliationStatus:
              evidence?.stored ? 'REQUIRED' : result.status === 'SIGNED' ? 'REQUIRED' : 'NOT_REQUIRED',
            signedDocumentHash: evidence?.hash ?? null,
            signedDocumentObjectKey: evidence?.objectKey ?? null,
            signedDocumentSizeBytes: evidence?.sizeBytes ?? null,
            signedDocumentSource: evidence?.source ?? null,
            signedDocumentVerificationStatus:
              evidence?.structurallyValid
                ? 'STRUCTURALLY_VALID'
                : 'NOT_VERIFIED',
            failureCode: evidence?.failureCode ?? null,
            signatureValueReference:
              result.signatureValueReference ?? null,
            signedAt: result.signedAt ?? null,
            status: result.status,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) {
      return (
        (await this.smartCaTransactions.findOne({ id: transaction.id }).exec()) ??
        transaction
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
      normalized.length > Math.ceil((SMART_CA_MAX_SIGNED_PDF_BYTES * 4) / 3) + 4 ||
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

  private async verifyStoredSmartCaDocument(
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

  private toSmartCaTransactionResponse(transaction: SmartCaSigningTransaction) {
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
        storageVerifiedAt:
          transaction.signedDocumentStorageVerifiedAt ?? null,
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
      signedByUserId: contract.signedByUserId ?? null,
      signatureHash: contract.signatureHash ?? null,
      signatureReference:
        contract.smartCaProviderTransactionId ??
        contract.smartCaTransactionId ??
        (contract.signatureMethod ? contract.id : null),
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
