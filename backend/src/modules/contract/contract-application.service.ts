import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decimalToSafeNumber } from '@common/utils/decimal.util';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import type { TransactionClient } from '@infra/database/transaction/transaction-manager.service';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { LoanService } from '@modules/loan/loan.service';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { ContractDocumentData } from './contract-document-data';
import {
  type ApplicationContractResponse,
  CONTRACT_TEMPLATE_VERSION,
  stableHash,
} from './contract-document-utils';
import {
  renderLoanApplicationContractPdf,
  sha256ContractPdf,
} from './loan-application-contract-pdf';
import { buildLoanApplicationDocumentData } from './loan-application-document-data';
import { Contract } from './schemas/contract.schema';
@Injectable()
export class ContractApplicationService {
  constructor(
    private readonly documentData: ContractDocumentData,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    private readonly transactions: TransactionManagerService,
    private readonly loanService: LoanService,
    private readonly storage: ObjectStorageService,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
  ) {}

  private latestApplication(loanId: string) {
    return this.contracts
      .findOne({ loanId, scope: 'APPLICATION', type: 'LOAN' })
      .sort({ version: -1, createdAt: -1 })
      .exec();
  }

  async ensureLoanApplicationContract(
    userId: string,
    loanId: string,
  ): Promise<ApplicationContractResponse> {
    const { identity, loan, terms, documentContext } =
      await this.documentData.loadApplicationContext(userId, loanId);
    const materialHash = stableHash({
      identity,
      loanId: loan.id,
      terms,
      templateVersion: CONTRACT_TEMPLATE_VERSION,
    });
    const latest = await this.latestApplication(loan.id);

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
      const concurrent = await this.latestApplication(loan.id);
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
    const loan = await this.documentData.findOwnedLoan(userId, loanId);
    return this.toApplicationResponse(
      await this.findCurrentApplicationContract(loan),
    );
  }

  async streamLoanApplicationContract(userId: string, loanId: string) {
    const loan = await this.documentData.findOwnedLoan(userId, loanId);
    const contract = await this.findCurrentApplicationContract(loan);
    if (contract.status === 'ACTIVE') {
      // The stored object is the immutable pre-sign offer. Compose the
      // signed representation from the persisted evidence so the viewer can
      // never label an unsigned cached PDF as signed.
      const signedPdf = renderLoanApplicationContractPdf(
        await this.documentData.buildApplicationSignedDocumentData(contract),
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

  async getLoanApplicationReview(userId: string, loanId: string) {
    const loan = await this.documentData.findOwnedLoan(userId, loanId);
    if (loan.contractFlowVersion === 2) {
      const { identity, terms } =
        await this.documentData.loadApplicationContext(userId, loanId, true);
      return {
        borrower: identity,
        contract: null,
        loan: {
          ...terms,
          id: loan.id,
          status: loan.status,
          contractFlowVersion: 2,
          applicationStep: loan.applicationStep,
          applicationConsentAt: loan.applicationConsentAt,
        },
      };
    }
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
        loan.status === 'APPLICATION' &&
        ['DRAFT', 'SIGNATURE', 'RECEIVED'].includes(
          loan.applicationStep ?? '',
        ) &&
        loan.applicationSignatureStatus !== 'SIGNED';
      if (!canRecover) {
        throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
      }

      // Review is also an entry point for legacy/partially persisted
      // applications. Reuse the canonical, idempotent generator instead of
      // turning a recoverable missing contract into a 404.
      await this.ensureLoanApplicationContract(userId, loanId);
      const repairedLoan = await this.documentData.findOwnedLoan(
        userId,
        loanId,
      );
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
        citizenIdMasked:
          typeof identity.citizenIdMasked === 'string'
            ? identity.citizenIdMasked
            : '',
        fullName:
          typeof identity.fullName === 'string' ? identity.fullName : '',
        phoneNumber:
          typeof identity.phoneNumber === 'string' ? identity.phoneNumber : '',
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

  async projectApplicationContract(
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

  async findCurrentApplicationContract(loan: Loan) {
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

  async toApplicationResponse(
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
