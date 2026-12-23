import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import {
  SMART_CA_SIGNING_PROVIDER,
  type SmartCaSigningProvider,
} from '@integrations/integration.types';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { InvestorAcceptance } from '@modules/investment/schemas/investor-acceptance.schema';
import { SmartCaAccountService } from '@modules/smart-ca/smart-ca-account.service';
import { SmartCaOAuthService } from '@modules/smart-ca/smart-ca-oauth.service';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { SMART_CA_MAX_PDF_BYTES } from './contract-document-utils';
import { ContractInvestorService } from './contract-investor.service';
import { ContractSmartCaEvidenceService } from './contract-smart-ca-evidence.service';
import { ContractSmartCaPollService } from './contract-smart-ca-poll.service';
import { sha256ContractPdf } from './loan-application-contract-pdf';
import { Contract } from './schemas/contract.schema';
import { SmartCaSigningTransaction } from './schemas/smart-ca-signing-transaction.schema';
@Injectable()
export class ContractSmartCaInvestorService {
  constructor(
    private readonly contractInvestor: ContractInvestorService,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @Optional()
    @InjectModel(InvestorAcceptance.name)
    private readonly investorAcceptances: Model<InvestorAcceptance> | undefined,
    @InjectModel(SmartCaSigningTransaction.name)
    private readonly smartCaTransactions: Model<SmartCaSigningTransaction>,
    private readonly contractSmartCaEvidence: ContractSmartCaEvidenceService,
    private readonly storage: ObjectStorageService,
    @Inject(SMART_CA_SIGNING_PROVIDER)
    private readonly smartCaProvider: SmartCaSigningProvider,
    private readonly smartCaAccount: SmartCaAccountService,
    private readonly smartCaOAuth: SmartCaOAuthService,
    private readonly config: ConfigService,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly contractSmartCaPoll: ContractSmartCaPollService,
  ) {}

  async createInvestorSmartCaSigningTransaction(
    investorId: string,
    loanId: string,
    contractId?: string,
    credentialId?: string,
  ) {
    await this.contractInvestor.assertInvestorApplicationAccess(
      investorId,
      loanId,
    );
    const loan = await this.contractInvestor.findLoanById(loanId);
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

    return this.startPdfSigning(investorId, loan, contract, credentialId);
  }

  async startPdfSigning(
    investorId: string,
    loan: { id: string },
    contract: Contract,
    credentialId?: string,
  ) {
    const action =
      contract.flowVersion === 2 ? 'LOAN_FUNDED_SIGN' : 'INVESTMENT_SIGN';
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
      if (item.smartCaProviderTransactionId)
        usedIds.add(item.smartCaProviderTransactionId);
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
      return this.contractSmartCaEvidence.toSmartCaTransactionResponse(
        existing,
      );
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

    let reservation: SmartCaSigningTransaction;
    try {
      reservation = await this.smartCaTransactions.create({
        action,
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
        if (race)
          return this.contractSmartCaEvidence.toSmartCaTransactionResponse(
            race,
          );
      }
      throw error;
    }

    let providerResult;
    try {
      providerResult = await this.smartCaProvider.createSigningTransaction({
        action,
        accessToken,
        borrowerId: investorId,
        contractHash: contract.documentHash,
        contractId: contract.id,
        contractVersion: contract.version,
        credentialId: reservation.credentialId ?? undefined,
        description: `Ký hợp đồng khoản vay ${loan.id}`,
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
    return this.contractSmartCaEvidence.toSmartCaTransactionResponse(updated);
  }

  async getInvestorSmartCaSigningTransaction(
    investorId: string,
    loanId: string,
    transactionId: string,
  ) {
    await this.contractInvestor.assertInvestorApplicationAccess(
      investorId,
      loanId,
    );
    const transaction =
      await this.contractSmartCaEvidence.findOwnedSmartCaTransaction(
        investorId,
        loanId,
        transactionId,
      );
    await this.contractSmartCaEvidence.expireSmartCaTransaction(transaction);
    const reconciled =
      await this.contractSmartCaPoll.pollSmartCaTransaction(transaction);
    await this.contractSmartCaPoll.verifyStoredSmartCaDocument(reconciled);
    return this.contractSmartCaEvidence.toSmartCaTransactionResponse(
      reconciled,
    );
  }

  async getCurrentInvestorSmartCaSigningTransaction(
    investorId: string,
    loanId: string,
  ) {
    await this.contractInvestor.assertInvestorApplicationAccess(
      investorId,
      loanId,
    );
    const loan = await this.contractInvestor.findLoanById(loanId);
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
      if (item.smartCaProviderTransactionId)
        usedIds.add(item.smartCaProviderTransactionId);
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
    await this.contractSmartCaEvidence.expireSmartCaTransaction(transaction);
    const reconciled =
      await this.contractSmartCaPoll.pollSmartCaTransaction(transaction);
    await this.contractSmartCaPoll.verifyStoredSmartCaDocument(reconciled);
    return this.contractSmartCaEvidence.toSmartCaTransactionResponse(
      reconciled,
    );
  }

  async confirmInvestorSmartCaSigningTransaction(
    investorId: string,
    loanId: string,
    transactionId: string,
  ) {
    if (this.config.get<string>('integrations.smartCaProvider') !== 'mock') {
      throw new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE);
    }
    await this.contractInvestor.assertInvestorApplicationAccess(
      investorId,
      loanId,
    );
    const transaction =
      await this.contractSmartCaEvidence.findOwnedSmartCaTransaction(
        investorId,
        loanId,
        transactionId,
      );
    await this.contractSmartCaEvidence.expireSmartCaTransaction(transaction);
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
    return this.contractSmartCaEvidence.toSmartCaTransactionResponse(
      updated ?? transaction,
    );
  }

  async validateInvestorSmartCaTransactionForInvestment(
    investorId: string,
    loanId: string,
    contractId: string,
    transactionId: string,
  ): Promise<SmartCaSigningTransaction> {
    const transaction =
      await this.contractSmartCaEvidence.findOwnedSmartCaTransaction(
        investorId,
        loanId,
        transactionId,
      );
    if (transaction.contractId !== contractId) {
      throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
    }
    await this.contractSmartCaEvidence.expireSmartCaTransaction(transaction);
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
              ? [
                  {
                    smartCaProviderTransactionId:
                      transaction.providerTransactionId,
                  },
                ]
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
}
