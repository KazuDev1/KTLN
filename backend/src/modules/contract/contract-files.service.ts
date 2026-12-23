import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { InvestorAcceptance } from '@modules/investment/schemas/investor-acceptance.schema';
import { borrowerLoanQuery } from '@modules/loan/borrower-loan.repository';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ContractDocumentData } from './contract-document-data';
import { ContractSmartCaEvidenceService } from './contract-smart-ca-evidence.service';
import { toFundedContractResponse } from './funded-contract-response.mapper';
import {
  renderLoanApplicationContractPdf,
  sha256ContractPdf,
} from './loan-application-contract-pdf';
import { Contract } from './schemas/contract.schema';
import { SmartCaSigningTransaction } from './schemas/smart-ca-signing-transaction.schema';
@Injectable()
export class ContractFilesService {
  constructor(
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @Optional()
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment> | undefined,
    @Optional()
    @InjectModel(InvestorAcceptance.name)
    private readonly investorAcceptances: Model<InvestorAcceptance> | undefined,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(SmartCaSigningTransaction.name)
    private readonly smartCaTransactions: Model<SmartCaSigningTransaction>,
    private readonly contractSmartCaEvidence: ContractSmartCaEvidenceService,
    private readonly storage: ObjectStorageService,
    private readonly documentData: ContractDocumentData,
  ) {}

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
    if (!investment.investorAcceptanceId) {
      const shared = await this.contracts
        .findOne({
          flowVersion: 2,
          loanId,
          status: { $in: ['ACTIVE', 'COMPLETED'] },
          signers: {
            $elemMatch: {
              userId: investorId,
              status: 'SIGNED',
              investmentIds: investment.id,
            },
          },
        })
        .exec();
      if (shared) return toFundedContractResponse(shared);
    }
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
    const loan = await borrowerLoanQuery(this.loans, loanId, userId).exec();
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
    if (contract.flowVersion === 2)
      return (await this.streamFinalContract(contract)).body;
    if (contract.status !== 'ACTIVE') {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
    if (
      contract.scope === 'FUNDED' &&
      (contract.finalizedAt || contract.signedAt)
    ) {
      return (await this.streamFinalContract(contract)).body;
    }
    if (contract.scope !== 'APPLICATION' || !contract.signedAt) {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
    if (
      contract.signatureMethod === 'SMART_CA' &&
      contract.smartCaTransactionId
    ) {
      const transaction = await this.smartCaTransactions
        .findOne({
          id: contract.smartCaTransactionId,
          contractId: contract.id,
          contractVersion: contract.version,
          contractHash: contract.documentHash,
          status: 'SIGNED',
        })
        .exec();
      if (!transaction)
        throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
      this.contractSmartCaEvidence.assertSmartCaEvidencePolicy(transaction);
      if (transaction.provider !== 'VNPT_SMART_CA_MOCK') {
        const signedKey = transaction.signedDocumentObjectKey;
        if (!signedKey)
          throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
        const stored = await this.storage.readLoanContractObject(signedKey);
        const body = Buffer.from(stored.body);
        if (
          stored.contentType !== 'application/pdf' ||
          body.length !== transaction.signedDocumentSizeBytes ||
          sha256ContractPdf(body) !== transaction.signedDocumentHash
        ) {
          throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
        }
        return body;
      }
    } else if (
      !contract.signatureObjectKey ||
      contract.signatureMethod !== 'HANDWRITTEN'
    ) {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
    return renderLoanApplicationContractPdf(
      await this.documentData.buildApplicationSignedDocumentData(contract),
    );
  }

  private async streamFinalContract(contract: Contract) {
    if (
      !contract.documentObjectKey ||
      contract.documentMimeType !== 'application/pdf'
    ) {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
    const stored = await this.storage.readLoanContractObject(
      contract.receiptObjectKey ?? contract.documentObjectKey,
    );
    if (
      contract.flowVersion === 2 &&
      sha256ContractPdf(Buffer.from(stored.body)) !==
        (contract.receiptHash ?? contract.documentHash)
    ) {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
    return {
      body: stored.body,
      contentType: 'application/pdf',
      contractId: contract.id,
      contractVersion: contract.version,
    };
  }
}
