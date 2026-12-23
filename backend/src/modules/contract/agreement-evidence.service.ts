import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '@modules/auth/auth.service';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { Contract, SigningParty } from './schemas/contract.schema';
import { ContractSignature } from './schemas/contract-signature.schema';
import { SmartCaSigningTransaction } from './schemas/smart-ca-signing-transaction.schema';
import { SignAgreementDto } from './dto/sign-agreement.dto';
import { ContractSmartCaInvestorService } from './contract-smart-ca-investor.service';
import { ContractSmartCaEvidenceService } from './contract-smart-ca-evidence.service';
import { ContractSmartCaPollService } from './contract-smart-ca-poll.service';
import { ContractSignatureService } from './contract-signature.service';
import { decodeSignaturePng } from './pdf/signature-png';
import { createHash } from 'crypto';

@Injectable()
export class AgreementEvidenceService {
  constructor(
    private auth: AuthService,
    private signature: ContractSignatureService,
    private provider: ContractSmartCaInvestorService,
    private evidence: ContractSmartCaEvidenceService,
    private poll: ContractSmartCaPollService,
    private config: ConfigService,
    @InjectModel(SmartCaSigningTransaction.name)
    private transactions: Model<SmartCaSigningTransaction>,
  ) {}
  private mockAllowed() {
    return (
      this.config.get('integrations.smartCaProvider') === 'mock' &&
      this.config.get('app.environment') !== 'production' &&
      this.config.get('integrations.smartCaEnvironment') !== 'production'
    );
  }
  private binding(c: Contract, userId: string) {
    return {
      borrowerId: userId,
      loanId: c.loanId!,
      contractId: c.id,
      contractHash: c.documentHash,
      contractVersion: c.version,
      action: 'LOAN_FUNDED_SIGN' as const,
    };
  }
  private async transaction(c: Contract, userId: string, id: string) {
    const tx = await this.evidence.findOwnedSmartCaTransaction(
      userId,
      c.loanId!,
      id,
    );
    if (
      Object.entries(this.binding(c, userId)).some(
        ([k, v]) => tx[k as keyof SmartCaSigningTransaction] !== v,
      )
    )
      throw new AppException(ErrorCode.SMART_CA_CONTRACT_MISMATCH);
    if (tx.provider === 'VNPT_SMART_CA_MOCK' && !this.mockAllowed())
      throw new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE);
    await this.evidence.expireSmartCaTransaction(tx);
    return tx;
  }
  async start(c: Contract, userId: string, credentialId?: string) {
    const current = await this.read(c, userId);
    if (
      current &&
      ['SIGNED', 'CREATED', 'PENDING_USER_CONFIRMATION'].includes(
        current.status,
      )
    )
      return current;
    // Release the unique reservation left by a timed-out or interrupted session.
    await this.transactions.updateMany(
      {
        ...this.binding(c, userId),
        status: { $in: ['CREATED', 'PENDING_USER_CONFIRMATION'] },
        expiresAt: { $lte: new Date() },
      },
      { $set: { status: 'EXPIRED', completedAt: new Date() } },
    );
    return this.provider.startPdfSigning(
      userId,
      { id: c.loanId! },
      c,
      credentialId,
    );
  }
  async read(c: Contract, userId: string, id?: string, confirm = false) {
    let tx: SmartCaSigningTransaction | null = id
      ? await this.transaction(c, userId, id)
      : await this.transactions
          .findOne({
            ...this.binding(c, userId),
            status: { $in: ['CREATED', 'PENDING_USER_CONFIRMATION', 'SIGNED'] },
            expiresAt: { $gt: new Date() },
          })
          .sort({ createdAt: -1 })
          .exec();
    if (!tx) return null;
    if (confirm) {
      if (tx.provider !== 'VNPT_SMART_CA_MOCK' || !this.mockAllowed())
        throw new AppException(ErrorCode.SMART_CA_PROVIDER_UNAVAILABLE);
      tx =
        (await this.transactions
          .findOneAndUpdate(
            {
              id: tx.id,
              status: 'PENDING_USER_CONFIRMATION',
              expiresAt: { $gt: new Date() },
            },
            {
              $set: {
                status: 'SIGNED',
                signedAt: new Date(),
                providerStatus: 1,
                providerStatusDescription: 'SUCCESS',
              },
            },
            { returnDocument: 'after' },
          )
          .exec()) ?? tx;
    }
    tx = await this.poll.pollSmartCaTransaction(tx);
    if (tx.status === 'SIGNED') await this.poll.verifyStoredSmartCaDocument(tx);
    return this.evidence.toSmartCaTransactionResponse(tx);
  }
  async verify(
    c: Contract,
    s: SigningParty,
    input: SignAgreementDto,
  ): Promise<ContractSignature> {
    const base = {
      id: s.id,
      userId: s.userId,
      loanId: c.loanId!,
      contractId: c.id,
      version: c.version,
      documentHash: c.documentHash,
      signatureMethod: input.signatureMethod,
    };
    if (!input.consentAccepted)
      throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
    if (input.signatureMethod === 'HANDWRITTEN') {
      const png = this.signature.decodeHandwrittenSignature(
        input.signatureData,
      );
      if (!decodeSignaturePng(png))
        throw new AppException(ErrorCode.SIGNATURE_UPLOAD_FAILED);
      await this.auth.verifyTransactionPin(s.userId, input.transactionPin!);
      const otp = await this.auth.verifySmartOtp(s.userId, {
        otp: input.smartOtp!,
      });
      const artifact = await this.signature.storeInvestorSignature(
        c.loanId!,
        s.id,
        input.signatureData,
      );
      return {
        ...base,
        ...artifact,
        signedAt: new Date(),
        verificationReference: otp.verificationReference ?? undefined,
      };
    }
    const tx = await this.transaction(c, s.userId, input.transactionId!);
    if (
      tx.status !== 'SIGNED' ||
      tx.expiresAt <= new Date() ||
      !tx.providerTransactionId
    )
      throw new AppException(ErrorCode.SMART_CA_TRANSACTION_NOT_SIGNED);
    await this.poll.verifyStoredSmartCaDocument(tx);
    this.evidence.assertSmartCaEvidencePolicy(tx);
    return {
      ...base,
      signedAt: tx.signedAt ?? new Date(),
      transactionId: tx.id,
      verificationReference: tx.providerTransactionId,
      signatureHash:
        tx.signedDocumentHash ??
        createHash('sha256').update(tx.id).digest('hex'),
      signatureObjectKey: tx.signedDocumentObjectKey ?? undefined,
    };
  }
}
