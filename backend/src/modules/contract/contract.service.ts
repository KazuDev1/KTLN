import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ContractAgreementService } from './contract-agreement.service';
import { ContractApplicationService } from './contract-application.service';
import { type ApplicationContractResponse } from './contract-document-utils';
import { ContractFilesService } from './contract-files.service';
import { ContractInvestorService } from './contract-investor.service';
import { ContractQueriesService } from './contract-queries.service';
import { ContractSignatureService } from './contract-signature.service';
import { ContractSmartCaBorrowerService } from './contract-smart-ca-borrower.service';
import { ContractSmartCaInvestorService } from './contract-smart-ca-investor.service';
import type { ContractStaffQueryDto } from './dto/contract-staff-query.dto';
import { SignFundedContractDto } from './dto/sign-funded-contract.dto';
import { SignLoanApplicationContractDto } from './dto/sign-loan-application-contract.dto';
import { Contract } from './schemas/contract.schema';
import { SmartCaSigningTransaction } from './schemas/smart-ca-signing-transaction.schema';

@Injectable()
export class ContractService {
  constructor(
    private readonly contractFiles: ContractFilesService,
    private readonly contractApplication: ContractApplicationService,
    private readonly contractSmartCaBorrower: ContractSmartCaBorrowerService,
    private readonly contractInvestor: ContractInvestorService,
    private readonly contractSmartCaInvestor: ContractSmartCaInvestorService,
    private readonly contractSignature: ContractSignatureService,
    private readonly contractAgreement: ContractAgreementService,
    private readonly queries: ContractQueriesService,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
  ) {}

  listForUser(userId: string) {
    return this.contracts
      .find({ userId })
      .select(
        '-signingDocument -signers -receiptObjectKey -signatureObjectKey -documentObjectKey -borrowerAcceptance.signatureObjectKey -investorAcceptancesSnapshot.signatureObjectKey',
      )
      .sort({ createdAt: -1 })
      .exec();
  }

  /** Staff oversight list of every contract dossier with signing status. */
  listForStaff(query: ContractStaffQueryDto) {
    return this.queries.listForStaff(query);
  }

  getByLoan(userId: string, loanId: string) {
    return this.contractFiles.getByLoan(userId, loanId);
  }

  getFinalContractForInvestor(investorId: string, loanId: string) {
    return this.contractFiles.getFinalContractForInvestor(investorId, loanId);
  }

  streamFinalContractForBorrower(userId: string, loanId: string) {
    return this.contractFiles.streamFinalContractForBorrower(userId, loanId);
  }

  streamFinalContractForInvestor(investorId: string, loanId: string) {
    return this.contractFiles.streamFinalContractForInvestor(
      investorId,
      loanId,
    );
  }

  readSignedContractForStaff(id: string) {
    return this.contractFiles.readSignedContractForStaff(id);
  }

  ensureLoanApplicationContract(
    userId: string,
    loanId: string,
  ): Promise<ApplicationContractResponse> {
    return this.contractApplication.ensureLoanApplicationContract(
      userId,
      loanId,
    );
  }

  getLoanApplicationContract(
    userId: string,
    loanId: string,
  ): Promise<ApplicationContractResponse> {
    return this.contractApplication.getLoanApplicationContract(userId, loanId);
  }

  streamLoanApplicationContract(userId: string, loanId: string) {
    return this.contractApplication.streamLoanApplicationContract(
      userId,
      loanId,
    );
  }

  createSmartCaSigningTransaction(
    userId: string,
    loanId: string,
    contractId?: string,
    credentialId?: string,
  ) {
    return this.contractSmartCaBorrower.createSmartCaSigningTransaction(
      userId,
      loanId,
      contractId,
      credentialId,
    );
  }

  checkSmartCaCertificate(userId: string, loanId: string, citizenId: string) {
    return this.contractSmartCaBorrower.checkSmartCaCertificate(
      userId,
      loanId,
      citizenId,
    );
  }

  getSmartCaSigningTransaction(
    userId: string,
    loanId: string,
    transactionId: string,
  ) {
    return this.contractSmartCaBorrower.getSmartCaSigningTransaction(
      userId,
      loanId,
      transactionId,
    );
  }

  getCurrentSmartCaSigningTransaction(userId: string, loanId: string) {
    return this.contractSmartCaBorrower.getCurrentSmartCaSigningTransaction(
      userId,
      loanId,
    );
  }

  reconcileSmartCaTransaction(
    userId: string,
    loanId: string,
    transactionId: string,
  ) {
    return this.contractSmartCaBorrower.reconcileSmartCaTransaction(
      userId,
      loanId,
      transactionId,
    );
  }

  confirmSmartCaSigningTransaction(
    userId: string,
    loanId: string,
    transactionId: string,
  ) {
    return this.contractSmartCaBorrower.confirmSmartCaSigningTransaction(
      userId,
      loanId,
      transactionId,
    );
  }

  getLoanApplicationReview(userId: string, loanId: string) {
    return this.contractApplication.getLoanApplicationReview(userId, loanId);
  }

  getInvestorLoanApplicationReview(investorUserId: string, loanId: string) {
    return this.contractInvestor.getInvestorLoanApplicationReview(
      investorUserId,
      loanId,
    );
  }

  getInvestorLoanApplicationContract(
    investorUserId: string,
    loanId: string,
  ): Promise<ApplicationContractResponse> {
    return this.contractInvestor.getInvestorLoanApplicationContract(
      investorUserId,
      loanId,
    );
  }

  streamInvestorLoanApplicationContract(
    investorUserId: string,
    loanId: string,
  ) {
    return this.contractInvestor.streamInvestorLoanApplicationContract(
      investorUserId,
      loanId,
    );
  }

  createInvestorSmartCaSigningTransaction(
    investorId: string,
    loanId: string,
    contractId?: string,
    credentialId?: string,
  ) {
    return this.contractSmartCaInvestor.createInvestorSmartCaSigningTransaction(
      investorId,
      loanId,
      contractId,
      credentialId,
    );
  }

  getInvestorSmartCaSigningTransaction(
    investorId: string,
    loanId: string,
    transactionId: string,
  ) {
    return this.contractSmartCaInvestor.getInvestorSmartCaSigningTransaction(
      investorId,
      loanId,
      transactionId,
    );
  }

  getCurrentInvestorSmartCaSigningTransaction(
    investorId: string,
    loanId: string,
  ) {
    return this.contractSmartCaInvestor.getCurrentInvestorSmartCaSigningTransaction(
      investorId,
      loanId,
    );
  }

  confirmInvestorSmartCaSigningTransaction(
    investorId: string,
    loanId: string,
    transactionId: string,
  ) {
    return this.contractSmartCaInvestor.confirmInvestorSmartCaSigningTransaction(
      investorId,
      loanId,
      transactionId,
    );
  }

  validateInvestorSmartCaTransactionForInvestment(
    investorId: string,
    loanId: string,
    contractId: string,
    transactionId: string,
  ): Promise<SmartCaSigningTransaction> {
    return this.contractSmartCaInvestor.validateInvestorSmartCaTransactionForInvestment(
      investorId,
      loanId,
      contractId,
      transactionId,
    );
  }

  signLoanApplicationContract(
    userId: string,
    loanId: string,
    contractId: string,
    consentAccepted: boolean,
    input?: SignLoanApplicationContractDto,
  ): Promise<ApplicationContractResponse> {
    return this.contractSignature.signLoanApplicationContract(
      userId,
      loanId,
      contractId,
      consentAccepted,
      input,
    );
  }

  storeInvestorSignature(
    loanId: string,
    investmentId: string,
    signatureData: string | undefined,
  ): Promise<{ signatureHash: string; signatureObjectKey: string }> {
    return this.contractSignature.storeInvestorSignature(
      loanId,
      investmentId,
      signatureData,
    );
  }

  deleteStoredSignature(objectKey: string | null | undefined) {
    return this.contractSignature.deleteStoredSignature(objectKey);
  }

  createForLoan(userId: string, loanId: string) {
    return this.contractAgreement.createForLoan(userId, loanId);
  }

  signContract(
    userId: string,
    loanId: string,
    input: SignFundedContractDto | string,
  ) {
    return this.contractAgreement.signContract(userId, loanId, input);
  }
}
