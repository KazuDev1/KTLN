import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { toDecimal128 } from '@common/utils/decimal.util';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { FineractService } from '@modules/fineract/fineract.service';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CreateLoanDto } from './dto/create-loan.dto';
import { RepaymentPreviewResponse } from './dto/repayment-preview.dto';
import { LoanEligibilityService } from './loan-eligibility.service';
import { LoanPreviewService } from './loan-preview.service';
import { LoanWorkflowService } from './loan-workflow.service';
import { Loan, LOAN_ACTIVE_APPLICATION_STATUSES } from './schemas/loan.schema';
@Injectable()
export class LoanDraftService {
  constructor(
    private readonly loanEligibility: LoanEligibilityService,
    private readonly fineract: FineractService,
    private readonly loanPreview: LoanPreviewService,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    private readonly workflow: LoanWorkflowService,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
  ) {}

  async createDraft(borrowerId: string, input: CreateLoanDto) {
    const { product, loanData } = await this.loanEligibility.validateLoanInput(
      borrowerId,
      input,
    );
    let draftPreview: RepaymentPreviewResponse | null = null;

    // A final submission may carry the stateless preview fingerprint. Validate
    // it before persistence so stale/tampered previews never create a Loan.
    if (input.previewFingerprint) {
      const client = await this.fineract.findClient(borrowerId);
      if (!client) throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);
      draftPreview = await this.loanPreview.calculateRepaymentPreview(
        loanData as Loan,
        product,
        client,
        null,
      );
      if (draftPreview.previewFingerprint !== input.previewFingerprint) {
        throw new AppException(ErrorCode.LOAN_PREVIEW_STALE);
      }
    }

    const fingerprint = input.previewFingerprint;
    const findExistingByFingerprint = async () => {
      if (!fingerprint) return null;
      const existingQuery: any = this.loans.findOne({
        borrowerId,
        draftCreationFingerprint: fingerprint,
      });
      return typeof existingQuery?.exec === 'function'
        ? existingQuery.exec()
        : existingQuery;
    };
    const isIdempotentlyReusable = (loan: Loan) =>
      loan.status === 'APPLICATION' &&
      (loan.applicationStep === 'DRAFT' || loan.applicationStep === 'RECEIVED');

    // Legacy /draft callers only reuse an actual draft or an already-submitted
    // record. The final-submission endpoint owns full active-application
    // idempotency; this endpoint must not hand an in-progress loan back as a
    // mutable draft.
    const existing = await findExistingByFingerprint();
    if (existing && isIdempotentlyReusable(existing)) {
      return existing;
    }
    try {
      const created = await this.loans.create({
        ...loanData,
        draftRepaymentPreview: draftPreview
          ? { ...draftPreview, currency: product.currency?.code ?? 'VND' }
          : null,
      });

      await this.workflow.recordWorkflowEvent({
        aggregateType: 'LOAN',
        aggregateId: String(created.id),
        eventType: 'LOAN_DRAFT_CREATED',
        actorRole: 'BORROWER',
        actorId: borrowerId,
        subjectId: borrowerId,
        idempotencyKey: 'draft-created',
        occurredAt: created.createdAt,
        details: {
          amount: String(
            Math.round(Number(created.amount?.toString?.() ?? created.amount)),
          ),
          currency: String(created.currency ?? 'VND'),
          termMonths: String(created.termMonths),
          annualInterestRate: String(created.annualInterestRate ?? '0'),
        },
      });

      return created;
    } catch (error: any) {
      // A concurrent retry can win the unique active-draft index between the
      // lookup above and insert. Re-read the winner and only reuse active
      // DRAFT/SUBMITTED records. Terminal records must never be reset/reused.
      if (error?.code === 11000 && fingerprint) {
        const concurrent = await findExistingByFingerprint();
        if (concurrent && isIdempotentlyReusable(concurrent)) {
          return concurrent;
        }

        // This is a defensive path for environments that still have the old
        // permanent unique index before the migration script is run. Nulling
        // the idempotency key creates a new attempt without mutating the old
        // terminal loan; the corrected partial index preserves the fingerprint
        // on normal CREATE_NEW inserts.
        if (concurrent) {
          const created = await this.loans.create({
            ...loanData,
            draftCreationFingerprint: null,
            draftRepaymentPreview: draftPreview
              ? { ...draftPreview, currency: product.currency?.code ?? 'VND' }
              : null,
          });

          await this.workflow.recordWorkflowEvent({
            aggregateType: 'LOAN',
            aggregateId: String(created.id),
            eventType: 'LOAN_DRAFT_CREATED',
            actorRole: 'BORROWER',
            actorId: borrowerId,
            subjectId: borrowerId,
            idempotencyKey: 'draft-created',
            occurredAt: created.createdAt,
            details: {
              amount: String(
                Math.round(
                  Number(created.amount?.toString?.() ?? created.amount),
                ),
              ),
              currency: String(created.currency ?? 'VND'),
              termMonths: String(created.termMonths),
              annualInterestRate: String(created.annualInterestRate ?? '0'),
            },
          });

          return created;
        }
      }
      throw error;
    }
  }

  /**
   * Prepares exactly one application for borrower contract signing. Preview
   * remains stateless; this method only persists the accepted terms and keeps
   * the loan at CONFIRMATION until explicit submission consent is recorded.
   */
  async submitApplication(borrowerId: string, input: CreateLoanDto) {
    if (!input.previewFingerprint) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_REQUIRED);
    }

    const { product, loanData } = await this.loanEligibility.validateLoanInput(
      borrowerId,
      input,
    );
    const client = await this.fineract.findClient(borrowerId);
    if (!client) throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);
    const preview = await this.loanPreview.calculateRepaymentPreview(
      loanData as Loan,
      product,
      client,
      null,
    );
    if (preview.previewFingerprint !== input.previewFingerprint) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_STALE);
    }

    const acceptedPreview = {
      ...preview,
      currency: product.currency?.code ?? 'VND',
    };
    const preparedData: Record<string, unknown> = {
      ...loanData,
      status: 'APPLICATION',
      applicationStep: 'CONFIRMATION',
      contractFlowVersion: 2,
      currency: product.currency?.code ?? 'VND',
      submittedAt: null,
      termsSnapshottedAt: null,
      acceptedPlatformFee: toDecimal128(preview.platformFee, 4),
      platformFeePolicyVersion: preview.platformFeeSnapshot.policyVersion,
      earlySettlementPolicySnapshot: {
        ...preview.earlySettlementPolicy,
        snapshotAt: new Date().toISOString(),
      },
      platformFeeTierId: preview.platformFeeSnapshot.tierId,
      platformFeePercentage: toDecimal128(
        preview.platformFeeSnapshot.percentageRate,
        8,
      ),
      platformFeeFixedAmount: toDecimal128(
        preview.platformFeeSnapshot.fixedAmount,
        4,
      ),
      platformFeeMin:
        preview.platformFeeSnapshot.minFee == null
          ? null
          : toDecimal128(preview.platformFeeSnapshot.minFee, 4),
      platformFeeMax:
        preview.platformFeeSnapshot.maxFee == null
          ? null
          : toDecimal128(preview.platformFeeSnapshot.maxFee, 4),
      grossPrincipal: toDecimal128(preview.grossPrincipal, 4),
      netDisbursementAmount: toDecimal128(preview.netDisbursementAmount, 4),
      acceptedRepaymentPreview: acceptedPreview,
      draftRepaymentPreview: null,
      applicationSignatureStatus: 'PENDING',
      currentApplicationContractId: null,
      currentApplicationContractVersion: null,
      signedApplicationContractHash: null,
      applicationContractSignedAt: null,
      decisionOutcome: 'PENDING',
      decisionReasons: [],
      requiresHumanDecision: false,
      aiScoringStatus: 'PENDING',
      aiScoringFailureCode: null,
      aiScoringFailureCategory: null,
      aiScoringAttemptCount: 0,
      aiScoringLastAttemptAt: null,
      aiScoringNextRetryAt: null,
    };
    const fingerprint = input.previewFingerprint;

    const existingQuery: any = this.loans.findOne({
      borrowerId,
      draftCreationFingerprint: fingerprint,
      status: { $in: LOAN_ACTIVE_APPLICATION_STATUSES },
    });
    const existing =
      typeof existingQuery?.exec === 'function'
        ? await existingQuery.exec()
        : existingQuery;
    if (existing && existing.applicationStep !== 'DRAFT') {
      return existing;
    }

    let submitted: any = null;
    if (
      existing?.status === 'APPLICATION' &&
      existing.applicationStep === 'DRAFT'
    ) {
      const updateQuery: any = this.loans.findOneAndUpdate(
        {
          id: existing.id,
          borrowerId,
          status: 'APPLICATION',
          applicationStep: 'DRAFT',
          draftCreationFingerprint: fingerprint,
        },
        {
          $set:
            existing.contractFlowVersion === 2
              ? preparedData
              : {
                  ...preparedData,
                  contractFlowVersion: 1,
                  applicationStep: 'SIGNATURE',
                },
        },
        { returnDocument: 'after' },
      );
      submitted =
        typeof updateQuery?.exec === 'function'
          ? await updateQuery.exec()
          : updateQuery;
    }

    if (!submitted) {
      try {
        submitted = await this.loans.create(preparedData);
      } catch (error: any) {
        if (error?.code === 11000) {
          const concurrentQuery: any = this.loans.findOne({
            borrowerId,
            draftCreationFingerprint: fingerprint,
            status: { $in: LOAN_ACTIVE_APPLICATION_STATUSES },
          });
          const concurrent =
            typeof concurrentQuery?.exec === 'function'
              ? await concurrentQuery.exec()
              : concurrentQuery;
          if (concurrent) {
            return concurrent;
          }
        }
        throw error;
      }
    }

    await this.auditLogs.create({
      action: 'LOAN_APPLICATION_PREPARED_FOR_CONFIRMATION',
      actorUserId: borrowerId,
      result: 'SUCCESS',
      targetId: submitted.id,
      targetType: 'LOAN',
      metadata: {
        amount: Number(submitted.amount.toString()),
        currency: submitted.currency,
        termMonths: submitted.termMonths,
        loanProductId: submitted.loanProductId,
        previewFingerprint: fingerprint,
        source: 'APPLICATION_PREPARE',
      },
    });

    return submitted;
  }

  async recoverApplication(borrowerId: string, previewFingerprint: string) {
    const loan = await this.loans
      .findOne({
        borrowerId,
        draftCreationFingerprint: previewFingerprint,
        status: { $in: LOAN_ACTIVE_APPLICATION_STATUSES },
      })
      .sort({ createdAt: -1, _id: -1 })
      .select(
        'id status contractFlowVersion applicationConsentAt applicationStep applicationSignatureStatus currentApplicationContractId',
      )
      .lean()
      .exec();

    if (!loan) return null;

    return {
      contractFlowVersion: loan.contractFlowVersion ?? 1,
      applicationConsentAt: loan.applicationConsentAt,
      applicationSignatureStatus: loan.applicationSignatureStatus ?? 'PENDING',
      applicationStep: loan.applicationStep ?? null,
      currentApplicationContractId: loan.currentApplicationContractId ?? null,
      id: loan.id,
      status: loan.status,
    };
  }
}
