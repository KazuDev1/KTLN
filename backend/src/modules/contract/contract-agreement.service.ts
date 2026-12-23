import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import {
  decimalToSafeNumber,
  decimalToScaledInteger,
} from '@common/utils/decimal.util';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { investorAcceptanceHash } from '@modules/investment/investor-acceptance-hash';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { InvestorAcceptance } from '@modules/investment/schemas/investor-acceptance.schema';
import { borrowerLoanQuery } from '@modules/loan/borrower-loan.repository';
import { LoanService } from '@modules/loan/loan.service';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import { AgreementSigningService } from './agreement-signing.service';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomUUID } from 'crypto';
import { Model } from 'mongoose';

import { ContractDocumentData } from './contract-document-data';
import { ContractSignatureService } from './contract-signature.service';
import { ContractSmartCaEvidenceService } from './contract-smart-ca-evidence.service';
import { SignFundedContractDto } from './dto/sign-funded-contract.dto';
import { toFundedContractResponse } from './funded-contract-response.mapper';
import {
  renderLoanApplicationContractPdf,
  sha256ContractPdf,
} from './loan-application-contract-pdf';
import { Contract } from './schemas/contract.schema';
@Injectable()
export class ContractAgreementService {
  private readonly logger = new Logger(ContractAgreementService.name);
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @Optional()
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment> | undefined,
    @Optional()
    @InjectModel(InvestorAcceptance.name)
    private readonly investorAcceptances: Model<InvestorAcceptance> | undefined,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly documentData: ContractDocumentData,
    private readonly storage: ObjectStorageService,
    private readonly transactions: TransactionManagerService,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly contractSignature: ContractSignatureService,
    private readonly contractSmartCaEvidence: ContractSmartCaEvidenceService,
    private readonly loanService: LoanService,
    @Optional() private readonly signing?: AgreementSigningService,
  ) {}

  /**
   * New loans open a shared signing round. Legacy loans finalize using
   * the existing application signature and investment acceptances.
   */
  async createForLoan(userId: string, loanId: string) {
    const requested = await this.loans.findOne({ id: loanId }).exec();
    if (!requested) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (requested.borrowerId !== userId) {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN);
    }
    if (requested.contractFlowVersion === 2)
      return this.signing!.publish(requested);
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
          isAutoInvest &&
          !['AUTO_INVEST_MANDATE', 'HANDWRITTEN'].includes(
            acceptance.signatureMethod,
          )
        ) {
          return true;
        }

        if (
          !isAutoInvest &&
          (!['HANDWRITTEN', 'SMART_CA'].includes(acceptance.signatureMethod) ||
            (acceptance.signatureMethod === 'HANDWRITTEN' &&
              (!acceptance.signatureHash || !acceptance.signatureObjectKey)) ||
            (acceptance.signatureMethod === 'SMART_CA' &&
              !acceptance.signatureHash))
        ) {
          return true;
        }

        return (
          !acceptance.signedAt ||
          acceptance.acceptanceHash !==
            investorAcceptanceHash(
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
    const documentData =
      await this.documentData.buildFinalAgreementDocumentData(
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
    const loan = await borrowerLoanQuery(this.loans, loanId, userId).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (loan.contractFlowVersion === 2)
      throw new AppException(ErrorCode.CONTRACT_NOT_SIGNABLE);
    const contract = await this.contracts
      .findOne({
        userId,
        loanId,
        type: 'LOAN',
        $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }],
      })
      .exec();
    if (!contract) throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    if (contract.status === 'ACTIVE') return toFundedContractResponse(contract);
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
      const signatureBody = this.contractSignature.decodeHandwrittenSignature(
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
      const transaction =
        await this.contractSmartCaEvidence.findOwnedSmartCaTransaction(
          userId,
          loanId,
          signingInput.transactionId,
        );
      await this.contractSmartCaEvidence.expireSmartCaTransaction(transaction);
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
}
