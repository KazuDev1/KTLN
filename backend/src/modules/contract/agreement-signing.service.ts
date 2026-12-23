import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { generateReferenceCode } from '@common/utils/id-generator';
import { randomUUID } from 'crypto';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import {
  decimalToSafeNumber,
  decimalToScaledInteger,
} from '@common/utils/decimal.util';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { LoanService } from '@modules/loan/loan.service';
import { LoanWorkflowService } from '@modules/loan/loan-workflow.service';
import { FundingLifecycleService } from '@modules/loan/funding-lifecycle.service';
import { User } from '@modules/users/schemas/user.schema';
import { NotificationService } from '@modules/notification/notification.service';
import { SystemSettingsService } from '@modules/system-settings/system-settings.service';
import { Contract, SigningParty } from './schemas/contract.schema';
import { ContractSignature } from './schemas/contract-signature.schema';
import { ContractDocumentData } from './contract-document-data';
import { buildLoanApplicationDocumentData } from './loan-application-document-data';
import {
  renderLoanApplicationContractPdf,
  sha256ContractPdf,
} from './loan-application-contract-pdf';
import { signingView } from './signing-view';
import { AgreementEvidenceService } from './agreement-evidence.service';
import {
  SignAgreementDto,
  AgreementVersionDto,
} from './dto/sign-agreement.dto';

const hour = 3600000;
function invalid(): never {
  throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
}
export function groupLenders(
  loan: Loan,
  investments: Investment[],
  names: Map<string, string>,
) {
  const lenders = new Map<string, SigningParty>();
  let total = 0n;
  for (const i of investments) {
    if (
      i.investorId === loan.borrowerId ||
      i.fundingState !== 'CONFIRMED' ||
      i.fundingPath !== 'CUSTODY' ||
      !i.fundingAuthorizedAt ||
      !names.get(i.investorId) ||
      decimalToScaledInteger(i.amount) <= 0n
    )
      invalid();
    const signer: SigningParty = lenders.get(i.investorId) ?? {
      id: randomUUID(),
      role: 'INVESTOR',
      userId: i.investorId,
      displayName: names.get(i.investorId)!,
      amount: 0,
      investmentIds: [],
      status: 'PENDING',
    };
    signer.investmentIds.push(i.id);
    signer.amount += decimalToSafeNumber(i.amount);
    total += decimalToScaledInteger(i.amount);
    lenders.set(i.investorId, signer);
  }
  if (
    !lenders.size ||
    total !== decimalToScaledInteger(loan.fundedAmount) ||
    total !== decimalToScaledInteger(loan.amount)
  )
    invalid();
  return [...lenders.values()];
}
export function assertVersion(c: Contract, input: AgreementVersionDto) {
  if (
    input.contractId !== c.id ||
    input.version !== c.version ||
    input.documentHash !== c.documentHash
  )
    throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
}
export function pendingParty(c: Contract, userId: string) {
  const signer = c.signers.find((s) => s.userId === userId);
  if (!signer) throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN);
  if (
    c.status !== 'PENDING' ||
    c.signingStatus !== 'PENDING' ||
    c.deadlineAt <= new Date() ||
    !['PENDING', 'SIGNING'].includes(signer.status)
  )
    throw new AppException(ErrorCode.CONTRACT_NOT_SIGNABLE);
  return signer;
}
@Injectable()
export class AgreementSigningService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AgreementSigningService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  constructor(
    @InjectModel(Contract.name) private contracts: Model<Contract>,
    @InjectModel(ContractSignature.name)
    private signatures: Model<ContractSignature>,
    @InjectModel(Loan.name) private loans: Model<Loan>,
    @InjectModel(Investment.name) private investments: Model<Investment>,
    @InjectModel(User.name) private users: Model<User>,
    @InjectModel(AuditLog.name) private audit: Model<AuditLog>,
    private transactions: TransactionManagerService,
    private documents: ContractDocumentData,
    private storage: ObjectStorageService,
    private evidence: AgreementEvidenceService,
    private settings: SystemSettingsService,
    private notifications: NotificationService,
    private workflow: LoanWorkflowService,
    private funding: FundingLifecycleService,
    private loanService: LoanService,
  ) {}
  private find(loanId: string, userId?: string) {
    return this.contracts
      .findOne({
        flowVersion: 2,
        scope: 'FUNDED',
        loanId,
        ...(userId ? { 'signers.userId': userId } : {}),
      })
      .sort({ version: -1 })
      .exec();
  }
  async owned(loanId: string, userId: string) {
    const c = await this.find(loanId, userId);
    if (!c) throw new AppException(ErrorCode.CONTRACT_NOT_FOUND);
    return c;
  }
  async view(loanId: string, userId?: string) {
    const c = await this.find(loanId, userId);
    return c ? signingView(c, userId) : null;
  }
  async mine(userId: string) {
    const rows = await this.contracts
      .find({ flowVersion: 2, 'signers.userId': userId })
      .select('-signingDocument')
      .sort({ generatedAt: -1 })
      .lean()
      .exec();
    return rows.map((c) => signingView(c, userId));
  }
  async content(loanId: string, userId: string) {
    const c = await this.owned(loanId, userId);
    const file = await this.storage.readLoanContractObject(
      c.receiptObjectKey ?? c.documentObjectKey!,
    );
    const body = Buffer.from(file.body);
    if (sha256ContractPdf(body) !== (c.receiptHash ?? c.documentHash))
      invalid();
    return body;
  }
  private committed(loanId: string) {
    return this.investments
      .find({ loanId, status: 'CONFIRMED' })
      .sort({ createdAt: 1, id: 1 })
      .exec();
  }
  async publish(loan: Loan) {
    if (
      loan.contractFlowVersion !== 2 ||
      loan.status !== 'FUNDED' ||
      !loan.applicationConsentAt ||
      loan.refundBatchId
    )
      invalid();
    const loanId = loan.id;
    const existing = await this.find(loanId);
    if (existing) {
      if (existing.signingStatus === 'PENDING' && !existing.notifiedAt)
        await this.issue(existing);
      return signingView(existing, loan.borrowerId);
    }
    const [investments, policy, context] = await Promise.all([
      this.committed(loanId),
      this.settings.getContractSigningPolicy(),
      this.documents.loadApplicationContext(loan.borrowerId, loanId, true),
    ]);
    const people = await this.users
      .find({ id: { $in: investments.map((i) => i.investorId) } })
      .select('id fullName')
      .exec();
    const signers = groupLenders(
      loan,
      investments,
      new Map(people.map((u) => [u.id, u.fullName])),
    );
    signers.push({
      id: randomUUID(),
      role: 'BORROWER',
      userId: loan.borrowerId,
      displayName: context.identity.fullName,
      amount: decimalToSafeNumber(loan.amount),
      investmentIds: [],
      status: 'PENDING',
    });
    const id = randomUUID(),
      referenceCode = generateReferenceCode('HD'),
      generatedAt = new Date(),
      version = 1;
    const data = buildLoanApplicationDocumentData(
      { ...context.documentContext, supportingDocuments: [], email: null },
      { loanId, contractId: referenceCode, version, generatedAt },
    );
    data.parties = signers.map(({ id, displayName, role, amount }) => ({
      id,
      displayName,
      role,
      amount,
    }));
    const pdf = renderLoanApplicationContractPdf(data);
    const documentHash = sha256ContractPdf(pdf);
    const file = await this.storage.uploadLoanContractPdf({
      body: pdf,
      loanId,
      documentHash,
      objectKey:
        'loans/' +
        loanId +
        '/contracts/shared/' +
        id +
        '/' +
        documentHash +
        '.pdf',
      version,
    });
    const deadlineAt = new Date(
      Date.now() + policy.signingDurationHours * hour,
    );
    const c = await this.contracts
      .findOneAndUpdate(
        { loanId, scope: 'FUNDED', version },
        {
          $setOnInsert: {
            id,
            referenceCode,
            loanId,
            userId: loan.borrowerId,
            flowVersion: 2,
            scope: 'FUNDED',
            type: 'LOAN',
            version,
            generatedAt,
            deadlineAt,
            reminderHours: policy.signingReminderHours,
            signingStatus: 'PENDING',
            status: 'PENDING',
            signers,
            signingDocument: data,
            termsSnapshot: context.terms,
            identitySnapshot: context.identity,
            documentHash,
            documentObjectKey: file.objectKey,
            documentMimeType: file.contentType,
            documentSizeBytes: file.fileSize,
          },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      )
      .exec();
    if (!c || c.flowVersion !== 2) invalid();
    await this.issue(c);
    return signingView(c, loan.borrowerId);
  }
  private async issue(c: Contract) {
    await this.loans.updateOne(
      { id: c.loanId, status: 'FUNDED', signingStatus: null },
      { $set: { signingStatus: 'PENDING', fundedAt: c.generatedAt } },
    );
    await this.notify(
      c,
      'issued',
      'Yêu cầu ký hợp đồng',
      'Khoản vay đã đủ vốn. Vui lòng đọc và ký hợp đồng trước hạn.',
    );
    await this.contracts.updateOne(
      { id: c.id },
      { $set: { notifiedAt: new Date() } },
    );
  }
  private async notify(
    c: Contract,
    key: string,
    title: string,
    body: string,
    onlyPending = false,
  ) {
    let sent = 0;
    for (const s of c.signers) {
      if (onlyPending && !['PENDING', 'SIGNING'].includes(s.status)) continue;
      await this.notifications.createOnce(
        ['agreement', c.id, key, s.id].join(':'),
        s.userId,
        title,
        body + ' (' + (c.referenceCode ?? c.id) + ')',
        'LOAN_FUNDING',
        { type: 'CONTRACT_SIGNING', loanId: c.loanId },
      );
      sent++;
    }
    return { sent };
  }
  async remind(loanId: string) {
    const c = await this.find(loanId);
    if (!c || c.signingStatus !== 'PENDING' || c.deadlineAt <= new Date())
      throw new AppException(ErrorCode.CONTRACT_NOT_SIGNABLE);
    return this.notify(
      c,
      'manual-' + Math.floor(Date.now() / 60000),
      'Nhắc ký hợp đồng',
      'Vui lòng hoàn tất ký hợp đồng trước hạn.',
      true,
    );
  }
  async start(
    loanId: string,
    userId: string,
    contractId: string,
    credentialId?: string,
  ) {
    const c = await this.owned(loanId, userId);
    const s = pendingParty(c, userId);
    if (contractId !== c.id)
      throw new AppException(ErrorCode.LOAN_CONTRACT_VERSION_MISMATCH);
    const result = await this.evidence.start(c, userId, credentialId);
    await this.contracts.updateOne(
      {
        id: c.id,
        signingStatus: 'PENDING',
        signers: { $elemMatch: { id: s.id, status: 'PENDING' } },
      },
      { $set: { 'signers.$.status': 'SIGNING' } },
    );
    return result;
  }
  async sign(loanId: string, userId: string, input: SignAgreementDto) {
    const c = await this.owned(loanId, userId);
    assertVersion(c, input);
    if (c.signers.some((s) => s.userId === userId && s.status === 'SIGNED'))
      return signingView(c, userId);
    const party = pendingParty(c, userId);
    const proof = await this.evidence.verify(c, party, input);
    const updated = await this.transactions.runInTransaction(
      async (session) => {
        const next = await this.contracts
          .findOneAndUpdate(
            {
              id: c.id,
              documentHash: c.documentHash,
              status: 'PENDING',
              signingStatus: 'PENDING',
              deadlineAt: { $gt: new Date() },
              signers: {
                $elemMatch: {
                  id: party.id,
                  userId,
                  status: { $in: ['PENDING', 'SIGNING'] },
                },
              },
            },
            {
              $set: {
                'signers.$.status': 'SIGNED',
                'signers.$.signedAt': proof.signedAt,
                'signers.$.signatureMethod': proof.signatureMethod,
                'signers.$.proof': proof,
              },
            },
            { session, returnDocument: 'after' },
          )
          .exec();
        if (!next) throw new AppException(ErrorCode.CONTRACT_NOT_SIGNABLE);
        await this.signatures.updateOne(
          { id: party.id },
          { $setOnInsert: proof },
          { session, upsert: true },
        );
        await this.audit.create(
          [
            {
              action: 'FINAL_CONTRACT_SIGNED',
              actorUserId: userId,
              result: 'SUCCESS',
              targetId: c.id,
              targetType: 'CONTRACT',
              metadata: {
                loanId,
                documentHash: c.documentHash,
                method: proof.signatureMethod,
                version: c.version,
              },
            },
          ],
          { session },
        );
        return next;
      },
    );
    await this.workflow.recordWorkflowEvent({
      aggregateType: 'LOAN',
      aggregateId: loanId,
      eventType: 'CONTRACT_SIGNED',
      actorRole: party.role,
      actorId: userId,
      subjectId: c.userId,
      idempotencyKey: 'contract-signed:' + c.id + ':' + party.id,
      occurredAt: proof.signedAt,
      details: {
        contractHash: c.documentHash,
        signatureHash: proof.signatureHash,
        signatureMethod: proof.signatureMethod,
        version: String(c.version),
      },
    });
    if (updated.signers.every((s) => s.status === 'SIGNED'))
      await this.finish(updated).catch(() =>
        this.logger.error('Agreement finalization pending recovery'),
      );
    return this.view(loanId, userId);
  }

  private async finish(c: Contract) {
    const loanId = c.loanId!;
    if (!c.signingDocument || !c.signers.every((s) => s.status === 'SIGNED'))
      invalid();
    const data = c.signingDocument;
    const investments = await this.committed(loanId);
    const byId = new Map(investments.map((i) => [i.id, i]));
    const snapshot: Contract['investorAcceptancesSnapshot'] = [];
    const parties: NonNullable<typeof data.parties> = [];
    let borrower: Contract['borrowerAcceptance'] = null;
    const original = await this.storage.readLoanContractObject(
      c.documentObjectKey!,
    );
    if (sha256ContractPdf(Buffer.from(original.body)) !== c.documentHash)
      invalid();
    for (const signer of c.signers) {
      const proof = signer.proof;
      if (
        !proof ||
        proof.id !== signer.id ||
        proof.documentHash !== c.documentHash ||
        proof.userId !== signer.userId ||
        proof.contractId !== c.id ||
        proof.version !== c.version
      )
        invalid();
      await this.signatures.updateOne(
        { id: proof.id },
        { $setOnInsert: proof },
        { upsert: true },
      );
      let image: Buffer | undefined;
      if (proof.signatureMethod === 'HANDWRITTEN') {
        image = Buffer.from(
          (
            await this.storage.readLoanContractSignature(
              proof.signatureObjectKey!,
            )
          ).body,
        );
        if (sha256ContractPdf(image) !== proof.signatureHash) invalid();
      }
      parties.push({
        id: signer.id,
        displayName: signer.displayName,
        role: signer.role,
        amount: signer.amount,
        signedAt: new Date(proof.signedAt).toISOString(),
        method: proof.signatureMethod,
        image,
      });
      const acceptance = {
        verificationMethod:
          proof.signatureMethod === 'SMART_CA'
            ? 'SMART_CA'
            : 'TRANSACTION_PIN_AND_SMART_OTP',
        verificationReference: proof.verificationReference ?? null,
        signatureMethod: proof.signatureMethod,
        signatureHash: proof.signatureHash,
      };
      if (signer.role === 'BORROWER') {
        if (signer.userId !== c.userId) invalid();
        borrower = {
          ...acceptance,
          signatureId: signer.id,
          sourceDocumentId: c.id,
          sourceDocumentVersion: c.version,
          sourceDocumentHash: c.documentHash,
          signedAt: proof.signedAt,
        };
      } else {
        let total = 0n;
        for (const investmentId of signer.investmentIds) {
          const inv = byId.get(investmentId);
          if (
            !inv ||
            inv.investorId !== signer.userId ||
            inv.fundingState !== 'CONFIRMED' ||
            inv.fundingPath !== 'CUSTODY'
          )
            invalid();
          total += decimalToScaledInteger(inv.amount);
          byId.delete(inv.id);
          snapshot.push({
            ...acceptance,
            acceptanceId: signer.id,
            investmentId,
            investorId: signer.userId,
            displayName: signer.displayName,
            amount: decimalToSafeNumber(inv.amount),
            currency: c.termsSnapshot.currency ?? 'VND',
            acceptedAt: proof.signedAt,
          });
        }
        if (total !== decimalToScaledInteger(signer.amount)) invalid();
      }
    }
    if (!borrower || !snapshot.length || byId.size) invalid();
    const body = renderLoanApplicationContractPdf({
      ...data,
      parties,
      integrity: { ...data.integrity, documentHash: c.documentHash },
    });
    const receiptHash = sha256ContractPdf(body);
    const receipt = await this.storage.uploadLoanContractPdf({
      body,
      documentHash: receiptHash,
      version: c.version,
      loanId,
      objectKey:
        'loans/' +
        loanId +
        '/contracts/shared/' +
        c.id +
        '/receipt-' +
        receiptHash +
        '.pdf',
    });
    const done = await this.contracts
      .findOneAndUpdate(
        {
          id: c.id,
          signingStatus: 'PENDING',
          status: 'PENDING',
          signers: { $not: { $elemMatch: { status: { $ne: 'SIGNED' } } } },
        },
        {
          $set: {
            receiptObjectKey: receipt.objectKey,
            receiptHash,
            signingStatus: 'SIGNED',
            status: 'ACTIVE',
            finalizedAt: new Date(),
            borrowerAcceptance: borrower,
            investorAcceptanceIds: snapshot.map((i) => i.acceptanceId),
            investorAcceptancesSnapshot: snapshot,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (done) await this.settle(done);
  }
  async decline(loanId: string, userId: string, input: AgreementVersionDto) {
    const c = await this.owned(loanId, userId);
    assertVersion(c, input);
    pendingParty(c, userId);
    await this.cancel(c, userId, input.reason);
    return this.view(loanId, userId);
  }
  private async cancel(c: Contract, userId?: string, reason?: string) {
    const now = new Date();
    const status = userId ? 'DECLINED' : 'EXPIRED';
    const cancelled = await this.contracts
      .findOneAndUpdate(
        {
          id: c.id,
          status: 'PENDING',
          signingStatus: 'PENDING',
          deadlineAt: userId ? { $gt: now } : { $lte: now },
          signers: {
            $elemMatch: {
              ...(userId ? { userId } : {}),
              status: { $in: ['PENDING', 'SIGNING'] },
            },
          },
        },
        {
          $set: {
            status: 'CANCELLED',
            signingStatus: status,
            cancelledAt: now,
            'signers.$[open].status': status,
            ...(userId ? { 'signers.$[open].declinedAt': now } : {}),
          },
        },
        {
          arrayFilters: [
            {
              'open.status': { $in: ['PENDING', 'SIGNING'] },
              ...(userId ? { 'open.userId': userId } : {}),
            },
          ],
          returnDocument: 'after',
        },
      )
      .exec();
    if (!cancelled) throw new AppException(ErrorCode.CONTRACT_NOT_SIGNABLE);
    await this.audit.create({
      action: 'CONTRACT_SIGNING_' + status,
      actorUserId: userId ?? 'SYSTEM',
      result: 'SUCCESS',
      targetId: c.id,
      targetType: 'CONTRACT',
      metadata: { loanId: c.loanId, reason },
    });
    await this.settle(cancelled);
  }
  private async settle(c: Contract) {
    const loanId = c.loanId!;
    const signed = c.signingStatus === 'SIGNED';
    const claim = await this.contracts.updateOne(
      {
        id: c.id,
        settledAt: null,
        $or: [
          { settlingAt: null },
          { settlingAt: { $lt: new Date(Date.now() - 5 * 60000) } },
        ],
      },
      { $set: { settlingAt: new Date() } },
    );
    if (!claim.modifiedCount) return;
    await this.loans.updateOne(
      { id: loanId, contractFlowVersion: 2, status: 'FUNDED' },
      { $set: { signingStatus: c.signingStatus } },
    );
    if (signed) {
      for (const s of c.signers.filter((s) => s.role === 'INVESTOR')) {
        await this.investments.updateMany(
          {
            loanId,
            id: { $in: s.investmentIds },
            investorId: s.userId,
            status: 'CONFIRMED',
          },
          {
            $set: {
              contractStatus: 'ACTIVE',
              signatureMethod: s.signatureMethod,
              signedAt: s.signedAt,
            },
          },
        );
      }
      await this.notify(
        c,
        'signed',
        'Đã ký đủ hợp đồng',
        'Tất cả các bên đã ký. Khoản vay đang được kiểm tra giải ngân.',
      );
      const result = await this.loanService.orchestrateFundedLoan(loanId);
      if (result.status === 'ACTIVE')
        await this.notify(
          c,
          'paid',
          'Đã giải ngân',
          'Khoản vay đã giải ngân thành công.',
        );
      // Keep monitoring until a successful payout, including staff retries.
      else return;
    } else {
      await this.funding.cancelUnsignedAgreement(
        loanId,
        c.signingStatus === 'DECLINED' ? 'SIGNING_DECLINED' : 'SIGNING_EXPIRED',
      );
      await this.investments.updateMany(
        { loanId },
        { $set: { contractStatus: 'CANCELLED' } },
      );
      await this.notify(
        c,
        'cancelled',
        'Hợp đồng đã hủy',
        c.signingStatus === 'DECLINED'
          ? 'Có bên từ chối ký. Hệ thống xử lý hoàn tiền.'
          : 'Đã hết hạn ký. Hệ thống xử lý hoàn tiền.',
      );
    }
    await this.contracts.updateOne(
      { id: c.id },
      { $set: { settledAt: new Date() } },
    );
  }
  onModuleInit() {
    this.timer = setInterval(() => void this.reconcile(), 60000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async reconcile() {
    if (this.running) return;
    this.running = true;
    try {
      const missing = this.loans
        .find({
          contractFlowVersion: 2,
          status: 'FUNDED',
          signingStatus: null,
          refundBatchId: null,
        })
        .cursor();
      for await (const loan of missing) {
        try {
          await this.publish(loan);
        } catch {
          this.logger.warn('Agreement publication deferred');
        }
      }
      const open = this.contracts
        .find({
          flowVersion: 2,
          settledAt: null,
          $or: [
            { settlingAt: null },
            { settlingAt: { $lt: new Date(Date.now() - 5 * 60000) } },
          ],
        })
        .cursor();
      for await (const c of open) {
        try {
          if (c.signingStatus !== 'PENDING') {
            await this.settle(c);
            continue;
          }
          if (c.signers.every((s) => s.status === 'SIGNED')) {
            await this.finish(c);
            continue;
          }
          const left = c.deadlineAt.getTime() - Date.now();
          if (left <= 0) {
            await this.cancel(c);
            continue;
          }
          if (!c.notifiedAt) await this.issue(c);
          const threshold = c.reminderHours
            .filter((h) => left <= h * hour)
            .sort((a, b) => a - b)[0];
          if (threshold)
            await this.notify(
              c,
              'reminder-' + threshold,
              'Sắp hết hạn ký hợp đồng',
              'Thời gian ký còn tối đa ' + threshold + ' giờ.',
              true,
            );
        } catch {
          this.logger.warn('Agreement reconciliation deferred');
        }
      }
    } catch {
      this.logger.error('Agreement recovery unavailable');
    } finally {
      this.running = false;
    }
  }
}
