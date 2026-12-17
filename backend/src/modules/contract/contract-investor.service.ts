import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decimalToSafeNumber } from '@common/utils/decimal.util';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ContractApplicationService } from './contract-application.service';
import { ContractDocumentData } from './contract-document-data';
import { type ApplicationContractResponse } from './contract-document-utils';
import { renderLoanApplicationContractPdf } from './loan-application-contract-pdf';
import { Contract } from './schemas/contract.schema';
@Injectable()
export class ContractInvestorService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    private readonly contractApplication: ContractApplicationService,
    private readonly documentData: ContractDocumentData,
    private readonly storage: ObjectStorageService,
  ) {}

  async findLoanById(loanId: string): Promise<Loan> {
    const loan = await this.loans.findOne({ id: loanId }).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    return loan;
  }

  async assertInvestorApplicationAccess(
    investorId: string,
    loanId: string,
  ): Promise<void> {
    const loan = await this.loans
      .findOne({ id: loanId })
      .select(
        'id borrowerId status currentApplicationContractId fundingStartedAt',
      )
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
      .select(
        'id signedAt signedContractHash signedContractVersion documentHash version',
      )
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
        fullName:
          typeof identity.fullName === 'string' ? identity.fullName : '',
      },
      contract: await this.contractApplication.toApplicationResponse(contract),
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
    return this.contractApplication.toApplicationResponse(contract);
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
}
