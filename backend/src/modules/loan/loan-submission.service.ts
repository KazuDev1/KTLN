import { hasApplicationConsent } from './application-consent';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { toDecimal128 } from '@common/utils/decimal.util';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import {
  TransactionManagerService,
  type TransactionClient,
} from '@infra/database/transaction/transaction-manager.service';
import {
  BlockchainService,
  buildLoanApplicationEvidenceInput,
} from '@modules/blockchain/blockchain.service';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { FineractService } from '@modules/fineract/fineract.service';
import { borrowerLoanQuery } from '@modules/loan/borrower-loan.repository';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BorrowingCapacityService } from './borrowing-capacity.service';
import { SubmitLoanDto } from './dto/submit-loan.dto';
import { aiInputDiagnostic } from './loan-ai-input';
import { blockchainFailureCode } from './loan-blockchain-error';
import { LoanEligibilityService } from './loan-eligibility.service';
import { LoanPreviewService } from './loan-preview.service';
import { purposeCategoryForLoanProduct } from './loan-purpose.policy';
import { AI_LOAN_INTENTS } from './loan-risk-prediction.constants';
import {
  isMonthlyInterestFrequency,
  isMonthlyRepaymentFrequency,
  repaymentProduct,
} from './loan-schedule-input';
import { LoanScoringRecoveryService } from './loan-scoring-recovery.service';
import { LoanWorkflowService } from './loan-workflow.service';
import { snapshotFromRecord } from './platform-fee-policy';
import { Loan } from './schemas/loan.schema';
@Injectable()
export class LoanSubmissionService {
  private readonly logger = new Logger(LoanSubmissionService.name);
  constructor(
    private readonly loanEligibility: LoanEligibilityService,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    private readonly loanScoringRecovery: LoanScoringRecoveryService,
    private readonly fineract: FineractService,
    private readonly loanPreview: LoanPreviewService,
    @Inject(BorrowingCapacityService)
    @Optional()
    private readonly borrowingCapacity: BorrowingCapacityService | undefined,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    @Inject(BlockchainService)
    @Optional()
    private readonly blockchain: BlockchainService | undefined,
    private readonly workflow: LoanWorkflowService,
    @Optional() private readonly transactions?: TransactionManagerService,
  ) {}

  async confirmApplication(borrowerId: string, loanId: string) {
    if (!this.transactions || !this.borrowingCapacity)
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
    let transitioned = false;
    await this.transactions.runInTransaction(async (session) => {
      transitioned = false;
      const loan = await this.loans
        .findOne({ id: loanId, borrowerId, contractFlowVersion: 2 })
        .session(session)
        .exec();
      if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
      if (loan.applicationConsentAt) return;
      if (
        loan.status !== 'APPLICATION' ||
        loan.applicationStep !== 'CONFIRMATION' ||
        !loan.acceptedRepaymentPreview
      )
        throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
      await this.borrowingCapacity?.reserveApplication(
        borrowerId,
        loanId,
        Number(loan.amount.toString()),
        { session },
      );
      const now = new Date();
      const update = await this.loans.updateOne(
        {
          id: loanId,
          borrowerId,
          applicationStep: 'CONFIRMATION',
          applicationConsentAt: null,
        },
        {
          $set: {
            applicationConsentAt: now,
            submittedAt: now,
            termsSnapshottedAt: now,
            applicationStep: 'RECEIVED',
          },
        },
        { session },
      );
      if (update.modifiedCount !== 1)
        throw new AppException(ErrorCode.LOAN_STATE_INVALID);
      await this.auditLogs.create(
        [
          {
            action: 'LOAN_APPLICATION_CONSENT_CONFIRMED',
            actorUserId: borrowerId,
            result: 'SUCCESS',
            targetId: loanId,
            targetType: 'LOAN',
            metadata: { previewFingerprint: loan.draftCreationFingerprint },
          },
        ],
        { session },
      );
      transitioned = true;
    });
    const submitted = await this.finalizeApplicationSubmissionAfterSignature(
      loanId,
      borrowerId,
      transitioned,
    );
    return {
      id: submitted.id,
      status: submitted.status,
      applicationStep: submitted.applicationStep,
      contractFlowVersion: 2,
      applicationConsentAt: submitted.applicationConsentAt,
    };
  }

  async submitLoan(borrowerId: string, draftId: string, input: SubmitLoanDto) {
    const eligibility = await this.loanEligibility.checkEligibility(borrowerId);
    if (!eligibility.eligible) {
      throw new AppException(ErrorCode.ELIGIBILITY_CHANGED, {
        details: { reasons: eligibility.reasons },
      });
    }

    const loan = await this.loans.findOne({
      id: draftId,
      borrowerId,
    });
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }

    if (loan.status === 'APPLICATION' && loan.applicationStep === 'RECEIVED') {
      // A response interruption or a previous gateway outage may have left
      // Mongo submitted while the evidence is not confirmed. Retrying the
      // same submit repairs only that evidence and never creates a new Loan.
      // New applications start risk scoring only after application consent is
      // signed, so a SUBMITTED record cannot auto-fund before that gate.
      const signedApplicationQuery: any = this.contracts.findOne({
        id: loan.currentApplicationContractId,
        loanId: loan.id,
        scope: 'APPLICATION',
        type: 'LOAN',
        status: 'ACTIVE',
        userId: borrowerId,
      });
      const signedApplication =
        typeof signedApplicationQuery?.lean === 'function'
          ? await signedApplicationQuery.lean().exec()
          : typeof signedApplicationQuery?.exec === 'function'
            ? await signedApplicationQuery.exec()
            : signedApplicationQuery;
      if (
        loan.applicationSignatureStatus === 'SIGNED' &&
        loan.currentApplicationContractId &&
        signedApplication &&
        loan.aiScoringStatus !== 'RUNNING' &&
        loan.aiScoringStatus !== 'COMPLETED'
      ) {
        this.loanScoringRecovery
          .executeAiScoring(String(loan._id))
          .catch(() => {
            this.logger.error(
              'Background AI scoring failed for loan [redacted]',
            );
          });
      }
      return (await this.recordLoanApplicationEvidence(loan)) ?? loan;
    }

    if (loan.status !== 'APPLICATION' || loan.applicationStep !== 'DRAFT') {
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
    }

    // The application Contract is generated and signed while a loan remains
    // DRAFT. Client-side button state is not an authorization boundary: only
    // a current, immutable, borrower-owned consent record can unlock submit.
    const signedApplicationContract = await this.contracts
      .findOne({
        id: loan.currentApplicationContractId,
        loanId: loan.id,
        scope: 'APPLICATION',
        status: 'ACTIVE',
        type: 'LOAN',
        userId: borrowerId,
        documentHash: loan.signedApplicationContractHash,
      })
      .exec();
    if (
      loan.applicationSignatureStatus !== 'SIGNED' ||
      !signedApplicationContract ||
      !loan.currentApplicationContractVersion ||
      signedApplicationContract.version !==
        loan.currentApplicationContractVersion
    ) {
      throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
    }

    // A borrower may save an incomplete draft, but every new submitted
    // application must have the controlled model taxonomy. Purpose text is
    // never used as a substitute.
    if (!AI_LOAN_INTENTS.includes(loan.loanIntent as any)) {
      throw new AppException(ErrorCode.LOAN_AI_INPUT_INCOMPLETE, {
        details: {
          missingFeatures: ['loan_intent'],
          missingInputs: [
            aiInputDiagnostic(
              'loan_intent',
              'LOAN_APPLICATION',
              loan.loanIntent ? 'invalid' : 'missing',
            ),
          ],
        },
      });
    }

    // The Mongo borrower UUID is never a valid Fineract clientId.
    const client = await this.fineract.findClient(borrowerId);
    if (!client) {
      throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);
    }
    const products = (await this.fineract.listLoanProducts()).map((p) =>
      repaymentProduct(p),
    );
    const product = products.find(
      (p) => String(p.id) === String(loan.loanProductId),
    );
    if (!product || product.status !== 'loanProduct.active') {
      throw new AppException(ErrorCode.PRODUCT_UNAVAILABLE);
    }

    const canonicalPurposeCategory = purposeCategoryForLoanProduct(
      product.shortName,
    );
    if (!canonicalPurposeCategory) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_PURPOSE_UNMAPPED, {
        details: { productShortName: product.shortName },
      });
    }
    if (loan.loanIntent !== canonicalPurposeCategory) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_PURPOSE_MISMATCH, {
        details: {
          productShortName: product.shortName,
          expected: canonicalPurposeCategory,
          received: loan.loanIntent ?? null,
        },
      });
    }

    if (loan.receivingAccountId) {
      const ownsAccount = await this.fineract.verifySavingsAccountOwnership(
        String(client.id),
        loan.receivingAccountId,
      );
      if (!ownsAccount)
        throw new AppException(ErrorCode.LOAN_RECEIVING_ACCOUNT_INVALID);
    }

    const principal = Number(loan.amount.toString());
    const effectiveLimit =
      await this.loanEligibility.getEffectiveBorrowingLimit(
        borrowerId,
        product,
      );
    if (effectiveLimit.activeLoanCount >= effectiveLimit.maxConcurrentLoans) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: 'Bạn đã đạt số lượng khoản vay tối đa được phép.',
      });
    }
    if (principal > effectiveLimit.borrowerMaxPrincipal) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: 'Số tiền vay vượt hạn mức tối đa cho mỗi khoản vay.',
        details: {
          creditLimit: effectiveLimit.borrowerMaxPrincipal,
          effectiveLimit: effectiveLimit.borrowerMaxPrincipal,
        },
      });
    }
    if (principal > effectiveLimit.availableBorrowingLimit) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: `Hạn mức vay khả dụng hiện tại của bạn là ${effectiveLimit.availableBorrowingLimit.toLocaleString('vi-VN')} ₫.`,
        details: {
          availableBorrowingLimit: effectiveLimit.availableBorrowingLimit,
        },
      });
    }
    if (
      !effectiveLimit.eligibleForProduct ||
      principal < effectiveLimit.effectiveMinPrincipal ||
      principal > effectiveLimit.effectiveMaxPrincipal
    ) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        details: {
          requestedAmount: principal,
          creditLimit: effectiveLimit.borrowerMaxPrincipal,
          productLimit: product.maxPrincipal!,
          effectiveLimit: effectiveLimit.effectiveMaxPrincipal,
        },
      });
    }

    const acceptedRate = Number(loan.acceptedInterestRatePerPeriod.toString());
    if (
      product.minInterestRatePerPeriod == null ||
      product.maxInterestRatePerPeriod == null ||
      acceptedRate < product.minInterestRatePerPeriod ||
      acceptedRate > product.maxInterestRatePerPeriod
    ) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_STALE, {
        message:
          'Product interest rate limits have changed. Re-preview required.',
      });
    }

    let expectedNumberOfRepayments = product.numberOfRepayments;
    if (isMonthlyRepaymentFrequency(product)) {
      if (loan.termMonths % product.repaymentEvery !== 0) {
        throw new AppException(ErrorCode.LOAN_TERM_INVALID, {
          message: 'Term is not a multiple of repaymentEvery',
        });
      }
      expectedNumberOfRepayments = loan.termMonths / product.repaymentEvery;
    }

    if (
      (product.maxNumberOfRepayments &&
        loan.termMonths > product.maxNumberOfRepayments) ||
      (product.minNumberOfRepayments &&
        loan.termMonths < product.minNumberOfRepayments)
    ) {
      throw new AppException(ErrorCode.LOAN_TERM_INVALID, {
        message: 'Term is outside allowed product limits',
      });
    }

    let annualRate = acceptedRate;
    if (isMonthlyInterestFrequency(product)) {
      annualRate = Number((annualRate * 12).toFixed(4));
    }

    const signedTerms = signedApplicationContract.termsSnapshot;
    const legacyFee = Number(
      loan.acceptedPlatformFee?.toString?.() ??
        loan.acceptedPlatformFee ??
        signedTerms.platformFee ??
        0,
    );
    const acceptedFeeSnapshot =
      snapshotFromRecord(signedTerms, principal) ??
      snapshotFromRecord(loan.acceptedRepaymentPreview, principal) ??
      snapshotFromRecord(
        {
          platformFee: legacyFee,
          grossPrincipal: principal,
          netDisbursementAmount: principal - legacyFee,
        },
        principal,
      );
    if (!acceptedFeeSnapshot) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_STALE, {
        message:
          'Signed application is missing the accepted platform fee snapshot',
      });
    }
    const acceptedPreview = await this.loanPreview.calculateRepaymentPreview(
      loan,
      product,
      client,
      String(loan.id),
      acceptedFeeSnapshot,
      signedTerms.earlySettlementPolicy ?? null,
    );
    expectedNumberOfRepayments = acceptedPreview.numberOfRepayments;
    const currentFingerprint = acceptedPreview.previewFingerprint;
    if (
      currentFingerprint !== input.previewFingerprint &&
      acceptedPreview.statelessPreviewFingerprint !== input.previewFingerprint
    ) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_STALE);
    }

    if (
      signedApplicationContract.previewFingerprint !==
        input.previewFingerprint ||
      Number(signedTerms.amount) !== principal ||
      Number(signedTerms.termMonths) !== loan.termMonths ||
      Number(signedTerms.annualInterestRate) !== annualRate
    ) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_STALE);
    }

    const submissionUpdate = {
      $set: {
        status: 'APPLICATION',
        applicationStep: 'RECEIVED',
        submittedAt: new Date(),
        termsSnapshottedAt: new Date(),
        currency: product.currency?.code,
        annualInterestRate: toDecimal128(annualRate, 4),
        expectedNumberOfRepayments,
        repaymentType:
          expectedNumberOfRepayments === 1 ? 'BULLET' : 'INSTALLMENT',
        acceptedInterestRatePerPeriod: toDecimal128(acceptedRate, 4),
        productInterestRateFrequencyType:
          product.interestRateFrequencyType?.code ?? '',
        productAmortizationType: product.amortizationType?.code ?? '',
        productInterestType: product.interestType?.code ?? '',
        productRepaymentEvery: product.repaymentEvery,
        productRepaymentFrequencyType: product.repaymentFrequencyType.code,
        acceptedPlatformFee: toDecimal128(acceptedFeeSnapshot.platformFee, 4),
        earlySettlementPolicySnapshot: signedTerms.earlySettlementPolicy
          ? {
              ...signedTerms.earlySettlementPolicy,
              snapshotAt:
                signedApplicationContract.signedAt?.toISOString?.() ??
                new Date().toISOString(),
            }
          : null,
        platformFeePolicyVersion: acceptedFeeSnapshot.policyVersion,
        platformFeeTierId: acceptedFeeSnapshot.tierId,
        platformFeePercentage: toDecimal128(
          acceptedFeeSnapshot.percentageRate,
          8,
        ),
        platformFeeFixedAmount: toDecimal128(
          acceptedFeeSnapshot.fixedAmount,
          4,
        ),
        platformFeeMin:
          acceptedFeeSnapshot.minFee == null
            ? null
            : toDecimal128(acceptedFeeSnapshot.minFee, 4),
        platformFeeMax:
          acceptedFeeSnapshot.maxFee == null
            ? null
            : toDecimal128(acceptedFeeSnapshot.maxFee, 4),
        grossPrincipal: toDecimal128(acceptedFeeSnapshot.grossPrincipal, 4),
        netDisbursementAmount: toDecimal128(
          acceptedFeeSnapshot.netDisbursementAmount,
          4,
        ),
        acceptedRepaymentPreview: {
          ...acceptedPreview,
          source: 'PLATFORM_FEE_POLICY',
          previewFingerprint: input.previewFingerprint,
          fingerprint: input.previewFingerprint,
          currency: product.currency?.code ?? 'VND',
        },
        aiScoringStatus: 'PENDING',
        aiScoringFailureCode: null,
        aiScoringFailureCategory: null,
        aiScoringAttemptCount: 0,
        aiScoringLastAttemptAt: null,
        aiScoringNextRetryAt: null,
      },
    };
    let updated: any;
    if (this.borrowingCapacity && this.loans.db?.startSession) {
      const session = await this.loans.db.startSession();
      try {
        await session.withTransaction(async () => {
          await this.borrowingCapacity!.reserveApplication(
            borrowerId,
            String(loan.id),
            principal,
            { session },
          );
          const updateQuery: any = this.loans.findOneAndUpdate(
            {
              id: draftId,
              status: 'APPLICATION',
              applicationStep: 'DRAFT',
              borrowerId,
            },
            submissionUpdate,
            { returnDocument: 'after', session },
          );
          updated =
            typeof updateQuery?.exec === 'function'
              ? await updateQuery.exec()
              : updateQuery;
          if (!updated)
            throw new AppException(ErrorCode.LOAN_SUBMISSION_FAILED);
        });
      } finally {
        await session.endSession();
      }
    } else {
      await this.borrowingCapacity?.reserveApplication(
        borrowerId,
        String(loan.id),
        principal,
      );
      updated = await this.loans.findOneAndUpdate(
        {
          id: draftId,
          status: 'APPLICATION',
          applicationStep: 'DRAFT',
          borrowerId,
        },
        submissionUpdate,
        { returnDocument: 'after' },
      );
    }

    if (!updated) {
      await this.borrowingCapacity?.releaseApplication(String(loan.id));
      throw new AppException(ErrorCode.LOAN_SUBMISSION_FAILED);
    }

    await this.auditLogs.create({
      action: 'LOAN_SUBMITTED',
      actorUserId: borrowerId,
      result: 'SUCCESS',
      targetId: String(updated._id),
      targetType: 'LOAN',
      metadata: {
        amount: principal,
        currency: updated.currency,
        termMonths: updated.termMonths,
        loanProductId: updated.loanProductId,
        submittedAt: updated.submittedAt,
        previewFingerprint: currentFingerprint,
        termsSnapshottedAt: updated.termsSnapshottedAt,
      },
    });

    this.loanScoringRecovery.executeAiScoring(String(updated._id)).catch(() => {
      this.logger.error('Background AI scoring failed for loan [redacted]');
    });

    return (await this.recordLoanApplicationEvidence(updated)) ?? updated;
  }

  /**
   * Commits the application lifecycle transition only after the contract
   * signature projection has been written in the same Mongo session.
   *
   * The PENDING_SIGNATURE -> SUBMITTED update is intentionally conditional so
   * duplicate sign requests are safe and only the winner owns the submission
   * side effects that run after commit.
   */
  async commitApplicationSubmissionAfterSignature(
    borrowerId: string,
    loanId: string,
    contract: Pick<Contract, 'id' | 'version' | 'documentHash'>,
    session?: TransactionClient,
  ): Promise<{ loan: Loan; transitioned: boolean }> {
    const candidateQuery = borrowerLoanQuery(this.loans, loanId, borrowerId);
    if (session && typeof candidateQuery.session === 'function') {
      candidateQuery.session(session);
    }
    const candidate =
      typeof candidateQuery?.exec === 'function'
        ? await candidateQuery.exec()
        : await candidateQuery;
    if (!candidate) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (
      this.borrowingCapacity &&
      candidate.status === 'APPLICATION' &&
      ['DRAFT', 'SIGNATURE', 'RECEIVED'].includes(
        candidate.applicationStep ?? '',
      )
    ) {
      await this.borrowingCapacity.reserveApplication(
        borrowerId,
        loanId,
        Number(candidate.amount?.toString?.() ?? candidate.amount),
        { session },
      );
    }

    const submittedAt = new Date();
    const options = {
      returnDocument: 'after' as const,
      ...(session ? { session } : {}),
    };
    const transitionedQuery: any = this.loans.findOneAndUpdate(
      {
        id: loanId,
        borrowerId,
        status: 'APPLICATION',
        applicationStep: { $in: ['DRAFT', 'SIGNATURE'] },
        applicationSignatureStatus: 'SIGNED',
        currentApplicationContractId: contract.id,
        currentApplicationContractVersion: contract.version,
        signedApplicationContractHash: contract.documentHash,
      },
      {
        $set: {
          status: 'APPLICATION',
          applicationStep: 'RECEIVED',
          submittedAt,
          termsSnapshottedAt: submittedAt,
        },
      },
      options,
    );
    const transitioned =
      typeof transitionedQuery?.exec === 'function'
        ? await transitionedQuery.exec()
        : transitionedQuery;
    if (transitioned) return { loan: transitioned, transitioned: true };

    const existingQuery: any = this.loans.findOne({
      id: loanId,
      borrowerId,
    });
    if (session && typeof existingQuery?.session === 'function') {
      existingQuery.session(session);
    }
    const existing =
      typeof existingQuery?.exec === 'function'
        ? await existingQuery.exec()
        : existingQuery;
    if (!existing) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (
      existing.status === 'APPLICATION' &&
      existing.applicationStep === 'RECEIVED' &&
      existing.applicationSignatureStatus === 'SIGNED' &&
      existing.currentApplicationContractId === contract.id &&
      existing.currentApplicationContractVersion === contract.version &&
      existing.signedApplicationContractHash === contract.documentHash
    ) {
      return { loan: existing, transitioned: false };
    }
    throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
  }

  /**
   * Runs submission side effects only after the signature transaction has
   * committed. Blockchain/audit/scoring failures must not roll back a valid
   * signature or turn the API into a second submission command.
   */
  async finalizeApplicationSubmissionAfterSignature(
    loanId: string,
    borrowerId: string,
    transitioned: boolean,
  ) {
    const loan = await borrowerLoanQuery(this.loans, loanId, borrowerId).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (transitioned) {
      await this.auditLogs.create({
        action: 'LOAN_SUBMITTED',
        actorUserId: borrowerId,
        result: 'SUCCESS',
        targetId: loan.id,
        targetType: 'LOAN',
        metadata: {
          amount: Number(loan.amount.toString()),
          currency: loan.currency,
          termMonths: loan.termMonths,
          loanProductId: loan.loanProductId,
          submittedAt: loan.submittedAt,
          source:
            loan.contractFlowVersion === 2
              ? 'APPLICATION_CONFIRMED'
              : 'APPLICATION_CONTRACT_SIGNED',
        },
      });
      await this.recordLoanApplicationEvidence(loan);
    }

    if (
      loan.status === 'APPLICATION' &&
      loan.applicationStep === 'RECEIVED' &&
      hasApplicationConsent(loan) &&
      loan.aiScoringStatus !== 'RUNNING' &&
      loan.aiScoringStatus !== 'COMPLETED'
    ) {
      void this.loanScoringRecovery
        .executeAiScoring(String(loan._id ?? loan.id))
        .catch(() => {
          this.logger.error(
            'Background AI scoring failed after application signature for loan [redacted]',
          );
        });
    }
    return loan;
  }

  async recordLoanApplicationEvidence(loan: any) {
    if (!this.blockchain || loan?.blockchainStatus === 'CONFIRMED') return loan;
    const input = buildLoanApplicationEvidenceInput(loan);
    if (!input) return loan;
    const eventId = `LOAN_SUBMITTED:${input.loanId}`;
    const executeUpdate = async (update: Record<string, unknown>) => {
      try {
        const query: any = this.loans.findOneAndUpdate(
          { id: input.loanId, borrowerId: loan.borrowerId },
          { $set: update },
          { returnDocument: 'after' },
        );
        return typeof query?.exec === 'function' ? await query.exec() : query;
      } catch {
        this.logger.error(
          'Unable to persist blockchain mapping for loan [redacted]',
        );
        return null;
      }
    };

    await executeUpdate({
      blockchainStatus: 'PENDING',
      blockchainEventId: eventId,
      blockchainLastError: null,
    });
    try {
      const result =
        await this.blockchain.recordLoanApplicationSubmitted(input);
      const update: Record<string, unknown> = {
        blockchainStatus: result.status,
        blockchainEventId: result.eventId,
        blockchainLastError: null,
      };
      if (result.transactionId) update.blockchainTxId = result.transactionId;
      if (result.blockNumber) update.blockchainBlockNumber = result.blockNumber;
      if (result.recordedAt)
        update.blockchainRecordedAt = new Date(result.recordedAt);
      await this.workflow.recordWorkflowEvent({
        aggregateType: 'LOAN',
        aggregateId: input.loanId,
        eventType: 'LOAN_APPLICATION_SUBMITTED',
        actorRole: 'BORROWER',
        actorId: String(loan.borrowerId),
        subjectId: String(loan.borrowerId),
        idempotencyKey: 'application-submitted',
        occurredAt: input.submittedAt,
        details: {
          amount: input.principalAmount,
          currency: input.currency,
          termMonths: String(input.termMonths),
          annualInterestRate: String(loan.annualInterestRate ?? '0'),
          applicationHash: input.applicationHash,
        },
      });
      if (
        loan.applicationSignatureStatus === 'SIGNED' &&
        loan.currentApplicationContractId
      ) {
        const contract = await this.contracts
          .findOne({
            id: loan.currentApplicationContractId,
            loanId: input.loanId,
          })
          .select(
            'id documentHash signedContractHash signatureHash signatureMethod version signedAt',
          )
          .lean()
          .exec();
        const contractHash =
          contract?.signedContractHash ?? contract?.documentHash;
        if (contractHash && contract?.signedAt) {
          const details: Record<string, string | number> = {
            contractHash,
            signatureMethod:
              contract.signatureMethod === 'SMART_CA'
                ? 'SMART_CA'
                : 'HANDWRITTEN',
            version: String(contract.version),
          };
          if (contract.signatureHash)
            details.signatureHash = contract.signatureHash;
          await this.workflow.recordWorkflowEvent({
            aggregateType: 'LOAN',
            aggregateId: input.loanId,
            eventType: 'CONTRACT_SIGNED',
            actorRole: 'BORROWER',
            actorId: String(loan.borrowerId),
            subjectId: String(loan.borrowerId),
            idempotencyKey: `contract-signed:${contract.id}:${contract.version}`,
            occurredAt: contract.signedAt,
            details,
          });
        }
      }
      return (await executeUpdate(update)) ?? loan;
    } catch (error: unknown) {
      // Never persist a gateway error body: it may include implementation
      // details, endpoints, credentials or an upstream stack trace.
      const failureCode = blockchainFailureCode(error);
      this.logger.error(`Blockchain evidence recording failed: ${failureCode}`);
      return (
        (await executeUpdate({
          blockchainStatus: 'FAILED',
          blockchainEventId: eventId,
          blockchainLastError: failureCode,
        })) ?? loan
      );
    }
  }
}
