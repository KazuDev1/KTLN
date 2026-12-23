import { Contract } from '../contract/schemas/contract.schema';
import { signingView } from '../contract/signing-view';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import { EkycService } from '@modules/ekyc/ekyc.service';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { FineractService } from '@modules/fineract/fineract.service';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { StaffUser } from '@modules/staff/schemas/staff-user.schema';
import { User } from '@modules/users/schemas/user.schema';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { StaffLoanReviewDetail } from './dto/staff-loan-review.dto';
import { FundingLifecycleService } from './funding-lifecycle.service';
import { sanitizeAiInputDiagnostics } from './loan-ai-input';
import { LoanDisbursementGuardsService } from './loan-disbursement-guards.service';
import { installmentDisplayStatus } from './loan-installment-display';
import { calculateActualOutstandingPrincipal } from './loan-outstanding-principal';
import { LoanReviewQueriesService } from './loan-review-queries.service';
import { disbursementSummary, toReviewNumber } from './loan-review-summary';
import { AUTO_APPROVAL_ACTOR_ID } from './loan-scoring.constants';
import { LoanSupportingDocumentService } from './loan-supporting-document.service';
import { OverdueServicingService } from './overdue-servicing.service';
import { normalizeOfficialRepaymentSchedule } from './repayment-schedule';
import { Loan } from './schemas/loan.schema';
@Injectable()
export class LoanReviewDetailService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    private readonly reviewQueries: LoanReviewQueriesService,
    private readonly fineract: FineractService,
    @Optional()
    @InjectModel(EkycProfile.name)
    private readonly ekycProfiles: Model<EkycProfile> | undefined,
    @Inject(EkycService)
    @Optional()
    private readonly ekycService: EkycService | undefined,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(BorrowerProfile.name)
    private readonly borrowerProfiles: Model<BorrowerProfile>,
    @Optional()
    @InjectModel(StaffUser.name)
    private readonly staffUsers: Model<StaffUser> | undefined,
    @Inject(LoanSupportingDocumentService)
    @Optional()
    private readonly supportingDocuments:
      LoanSupportingDocumentService | undefined,
    private readonly loanDisbursementGuards: LoanDisbursementGuardsService,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    private readonly creditScore: CreditScoreService,
    @Inject(FundingLifecycleService)
    @Optional()
    private readonly fundingLifecycle: FundingLifecycleService | undefined,
    @Inject(OverdueServicingService)
    @Optional()
    private readonly overdueServicing: OverdueServicingService | undefined,
    @Optional()
    @InjectModel(Contract.name)
    private agreements?: Model<Contract>,
  ) {}

  async getLoanReviewDetail(
    loanId: string,
    actor?: AuthenticatedUser,
  ): Promise<StaffLoanReviewDetail> {
    const loan = await this.loans.findOne({ id: loanId }).lean().exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    const decisionUserId = loan.approvedBy ?? loan.rejectedBy;
    const [
      items,
      products,
      legacyEkyc,
      secureEkyc,
      borrower,
      borrowerProfile,
      decisionUser,
      supportingDocuments,
      fundedAgreement,
      coreLoan,
      loanPayments,
    ] = await Promise.all([
      this.reviewQueries.mapReviewItems([loan]),
      Promise.resolve().then(() => this.fineract.listLoanProducts()),
      this.ekycProfiles
        ? this.ekycProfiles
            .findOne({ userId: loan.borrowerId })
            .select('id status citizenIdMasked fullName')
            .lean()
            .exec()
        : Promise.resolve(null),
      this.ekycService
        ? this.ekycService.adminDetailForUser(loan.borrowerId, actor)
        : Promise.resolve(null),
      this.users
        .findOne({ id: loan.borrowerId })
        .select('phoneNumber email dateOfBirth')
        .lean()
        .exec(),
      this.borrowerProfiles
        .findOne({ userId: loan.borrowerId })
        .select('employmentStatus employerName monthlyIncome')
        .lean()
        .exec(),
      decisionUserId && this.staffUsers
        ? this.staffUsers
            .findOne({ id: decisionUserId })
            .select('fullName email id')
            .lean()
            .exec()
        : Promise.resolve(null),
      this.supportingDocuments
        ? this.supportingDocuments.listForStaff(loanId)
        : Promise.resolve([]),
      this.loanDisbursementGuards.findFinalFundedAgreement(loanId),
      loan.fineractLoanId
        ? this.fineract.getLoan(loan.fineractLoanId).catch(() => null)
        : Promise.resolve(null),
      this.payments
        .find({ loanId })
        .sort({ createdAt: 1, id: 1 })
        .lean()
        .exec(),
    ]);
    const creditProfile = await this.creditScore.getCreditProfile(
      loan.borrowerId,
    );
    // Staff detail is read-only. The operational capacity service persists reconciliation.
    // A dedicated authoritative capacity snapshot is not yet available for this view.
    const capacity = null;
    const funding = this.fundingLifecycle
      ? await this.fundingLifecycle.staffSummary(loan)
      : null;
    const servicingProjection =
      this.overdueServicing && coreLoan
        ? await this.overdueServicing.project(loan, coreLoan)
        : null;
    const item = items[0];
    const disbursement = disbursementSummary(
      loan,
      await this.loanDisbursementGuards.disbursementGuards(
        loan,
        fundedAgreement,
      ),
    );
    const decisionActorName =
      decisionUser?.fullName ||
      decisionUser?.email ||
      (decisionUserId === AUTO_APPROVAL_ACTOR_ID ? 'Hệ thống tự động' : null);
    const acceptedPreview = (loan.acceptedRepaymentPreview ?? null) as any;
    const product = products.find(
      (entry) => String(entry.id) === String(loan.loanProductId),
    );
    const preview = acceptedPreview
      ? {
          source: 'FINERACT' as const,
          fingerprint: acceptedPreview.fingerprint ?? null,
          totalPrincipal: toReviewNumber(acceptedPreview.totalPrincipal),
          totalInterest: toReviewNumber(acceptedPreview.totalInterest),
          platformFee:
            toReviewNumber(acceptedPreview.platformFee) ??
            toReviewNumber(loan.acceptedPlatformFee),
          totalFees: toReviewNumber(acceptedPreview.totalFees),
          otherScheduleFees: toReviewNumber(acceptedPreview.otherScheduleFees),
          totalCost: toReviewNumber(acceptedPreview.totalCost),
          totalRepayment: toReviewNumber(acceptedPreview.totalRepayment),
          installments: Array.isArray(acceptedPreview.installments)
            ? acceptedPreview.installments
            : [],
        }
      : null;
    const official = coreLoan?.repaymentSchedule?.periods?.length
      ? normalizeOfficialRepaymentSchedule(loan, coreLoan)
      : null;
    const repaymentPayments = (loanPayments ?? []).filter(
      (payment: any) => payment.type === 'REPAYMENT',
    );
    const distributionPayments = (loanPayments ?? []).filter(
      (payment: any) => payment.type === 'INVESTOR_RETURN',
    );
    const paymentAmount = (payment: any, field: string) =>
      toReviewNumber(payment?.[field]) ?? 0;
    const completedRepayments = repaymentPayments.filter(
      (payment: any) => payment.status === 'COMPLETED',
    );
    const totalPaid = completedRepayments.reduce(
      (sum: number, payment: any) => sum + paymentAmount(payment, 'amount'),
      0,
    );
    const principalPaid = completedRepayments.reduce(
      (sum: number, payment: any) =>
        sum + paymentAmount(payment, 'principalAmount'),
      0,
    );
    const interestPaid = completedRepayments.reduce(
      (sum: number, payment: any) =>
        sum + paymentAmount(payment, 'interestAmount'),
      0,
    );
    const fallbackType =
      loan.repaymentType ??
      (Number(loan.expectedNumberOfRepayments) === 1
        ? 'BULLET'
        : 'INSTALLMENT');
    const fallbackPrincipal = toReviewNumber(loan.amount) ?? 0;
    const repaymentSummary = {
      source: official ? ('FINERACT' as const) : ('UNAVAILABLE' as const),
      repaymentType: official?.repaymentType ?? fallbackType,
      totalPrincipal: official?.totalPrincipal ?? fallbackPrincipal,
      totalInterest:
        official?.totalInterest ?? toReviewNumber(preview?.totalInterest),
      totalRepayment:
        official?.totalRepayment ?? toReviewNumber(preview?.totalRepayment),
      totalPaid,
      principalPaid,
      interestPaid,
      remainingPrincipal:
        official?.actualOutstandingPrincipal ??
        calculateActualOutstandingPrincipal(fallbackPrincipal, principalPaid),
      scheduledRemainingPrincipal:
        official?.scheduledRemainingPrincipal ??
        official?.remainingPrincipal ??
        calculateActualOutstandingPrincipal(fallbackPrincipal, principalPaid),
      actualOutstandingPrincipal:
        official?.actualOutstandingPrincipal ??
        calculateActualOutstandingPrincipal(fallbackPrincipal, principalPaid),
      remainingTotal:
        official?.remainingTotal ??
        (toReviewNumber(preview?.totalRepayment) == null
          ? null
          : Math.max(
              0,
              (toReviewNumber(preview?.totalRepayment) ?? fallbackPrincipal) -
                totalPaid,
            )),
      nextInstallment: official?.nextInstallment
        ? {
            installmentNumber: official.nextInstallment.installmentNumber,
            dueDate: official.nextInstallment.dueDate,
            principalDue:
              official.nextInstallment.principalDue -
              official.nextInstallment.principalPaid,
            interestDue:
              official.nextInstallment.interestDue -
              official.nextInstallment.interestPaid,
            totalDue: official.nextInstallment.remainingTotal,
          }
        : null,
      installments: (official?.installments ?? []).map((installment: any) => ({
        installmentNumber: installment.installmentNumber,
        dueDate: installment.dueDate,
        principalDue: installment.principalDue,
        interestDue: installment.interestDue,
        totalDue: installment.total,
        totalPaid: installment.totalPaid,
        remainingTotal: installment.remainingTotal,
        status: installment.status,
        displayStatus: installmentDisplayStatus(
          installment as {
            remainingTotal: number;
            totalPaid: number;
            status: string;
            dueDate: string | null;
          },
        ),
        feesDue: toReviewNumber((installment as { feesDue?: unknown }).feesDue),
        penaltyDue: toReviewNumber(
          (installment as { penaltyDue?: unknown }).penaltyDue,
        ),
      })),
      history: repaymentPayments.map((payment: any) => ({
        id: String(payment.id),
        installmentNumber: payment.installmentNumber ?? null,
        amount: paymentAmount(payment, 'amount'),
        principalAmount: paymentAmount(payment, 'principalAmount'),
        interestAmount: paymentAmount(payment, 'interestAmount'),
        status: payment.status,
        allocationStatus: payment.allocationStatus ?? null,
        completedAt: payment.completedAt ?? null,
      })),
      distributions: distributionPayments.map((payment: any) => ({
        id: String(payment.id),
        investmentId: payment.investmentId ?? null,
        amount: paymentAmount(payment, 'amount'),
        principalAmount: paymentAmount(payment, 'principalAmount'),
        interestAmount: paymentAmount(payment, 'interestAmount'),
        status: payment.status,
        completedAt: payment.completedAt ?? null,
      })),
    };
    return {
      ...item,
      ...(loan.contractFlowVersion === 2 && this.agreements
        ? {
            signing: await this.agreements
              .findOne({ loanId, flowVersion: 2 })
              .sort({ version: -1 })
              .exec()
              .then((c) => (c ? signingView(c) : null)),
          }
        : {}),
      disbursement,
      repaymentSummary,
      acceptedTerms: {
        principal: item.amount,
        currency: loan.currency ?? item.currency,
        termMonths: item.termMonths,
        repaymentType: repaymentSummary.repaymentType,
        annualInterestRate: toReviewNumber(loan.annualInterestRate),
        interestRatePerPeriod: toReviewNumber(
          loan.acceptedInterestRatePerPeriod,
        ),
        repaymentEvery: loan.productRepaymentEvery ?? null,
        repaymentFrequencyType: loan.productRepaymentFrequencyType ?? null,
        interestRateFrequencyType:
          loan.productInterestRateFrequencyType ?? null,
        interestType: loan.productInterestType ?? null,
        amortizationType: loan.productAmortizationType ?? null,
        expectedNumberOfRepayments: loan.expectedNumberOfRepayments ?? null,
        expectedDisbursementDate: loan.expectedDisbursementDate ?? null,
        purpose: loan.purpose ?? '',
        platformFee: toReviewNumber(loan.acceptedPlatformFee),
      },
      product: { id: Number(loan.loanProductId), name: product?.name ?? null },
      borrowerProfile: {
        phoneNumber: borrower?.phoneNumber ?? null,
        email: borrower?.email ?? null,
        dateOfBirth: borrower?.dateOfBirth ?? null,
        address:
          secureEkyc?.currentAddress ?? secureEkyc?.permanentAddress ?? null,
        employmentStatus: borrowerProfile?.employmentStatus ?? null,
        employerName: borrowerProfile?.employerName ?? null,
        monthlyIncome: toReviewNumber(borrowerProfile?.monthlyIncome),
      },
      actualDisbursementDate: loan.actualDisbursementDate ?? null,
      funding,
      servicing: {
        source: servicingProjection ? 'FINERACT' : 'STORED',
        repaymentStatus: servicingProjection
          ? servicingProjection.repaymentStatus
          : (loan.repaymentStatus ?? null),
        overdueDays:
          servicingProjection?.overdueDays ?? loan.overdueDays ?? null,
        overdueTier: servicingProjection
          ? (servicingProjection.overdueTier?.resultingStatus ?? null)
          : (loan.overdueTierId ?? null),
        defaultedAt: loan.defaultedAt ?? null,
        overduePrincipal: servicingProjection
          ? servicingProjection.installments
              .filter((entry) => entry.overdueDays > 0)
              .reduce((sum, entry) => sum + entry.principalRemaining, 0)
          : null,
        unpaidDueInterest: servicingProjection
          ? servicingProjection.installments
              .filter((entry) => entry.overdueDays > 0)
              .reduce((sum, entry) => sum + entry.interestRemaining, 0)
          : null,
        penaltyOutstanding:
          servicingProjection?.remainingOverdueCharges ?? null,
        stopNormalInterestAtDefault:
          servicingProjection?.config.stopNormalInterestAtDefault ??
          loan.overduePolicySnapshot?.stopNormalInterestAtDefault ??
          null,
        stopPenaltyAtDefault:
          servicingProjection?.config.stopPenaltyAtDefault ??
          loan.overduePolicySnapshot?.stopPenaltyAtDefault ??
          null,
      },
      capacity,
      creditProfile: {
        score: creditProfile.score,
        rating: creditProfile.band?.rating ?? null,
        maxLoanAmount: creditProfile.maxLoanAmount,
        debtGroup: creditProfile.debtGroup,
        riskDataAvailable: creditProfile.riskDataAvailable,
      },
      ekyc: {
        profileId: secureEkyc?.id ?? legacyEkyc?.id ?? null,
        status:
          secureEkyc?.status ?? legacyEkyc?.status ?? item.borrower.ekycStatus,
        maskedCitizenId:
          secureEkyc?.citizenId ?? legacyEkyc?.citizenIdMasked ?? null,
        fullName:
          secureEkyc?.fullName ??
          legacyEkyc?.fullName ??
          item.borrower.fullName,
        approvedAt: secureEkyc?.approvedAt ?? null,
        livenessPassed: secureEkyc?.livenessPassed ?? null,
        faceMatchScore: secureEkyc?.faceMatchScore ?? null,
        images: Array.isArray(secureEkyc?.images) ? secureEkyc.images : [],
      },
      supportingDocuments,
      aiAssessment: {
        score: item.aiRiskScore,
        probabilityOfDefault: item.aiProbabilityOfDefault,
        riskLevel: item.aiRiskLevel,
        recommendation: item.aiRecommendation,
        modelVersion: loan.aiModelVersion ?? null,
        scoredAt: loan.aiScoredAt ?? null,
        scoringStatus: loan.aiScoringStatus ?? null,
        scoringFailureCode: loan.aiScoringFailureCode ?? null,
        scoringFailureCategory: loan.aiScoringFailureCategory ?? null,
        missingInputs: Array.isArray(loan.aiScoringMissingInputs)
          ? sanitizeAiInputDiagnostics(loan.aiScoringMissingInputs)
          : [],
        predictedStatus:
          loan.aiPredictedStatus === 0 || loan.aiPredictedStatus === 1
            ? loan.aiPredictedStatus
            : null,
      },
      repaymentPreview: preview,
      decision: {
        approvedBy: loan.approvedBy ?? null,
        approvedByName: loan.approvedBy ? decisionActorName : null,
        approvedAt: loan.approvedAt ?? null,
        rejectedBy: loan.rejectedBy ?? null,
        rejectedByName: loan.rejectedBy ? decisionActorName : null,
        rejectedAt: loan.rejectedAt ?? null,
        rejectionReason: loan.rejectionReason ?? null,
        mode: loan.decisionMode ?? null,
        outcome: loan.decisionOutcome ?? null,
        source: loan.decisionSource ?? null,
        reasons: Array.isArray(loan.decisionReasons)
          ? loan.decisionReasons
          : [],
        policyVersion: loan.decisionPolicyVersion ?? null,
        policySnapshot: loan.decisionPolicySnapshot ?? null,
        evaluatedAt: loan.decisionEvaluatedAt ?? null,
        decidedAt: loan.decisionDecidedAt ?? null,
        requiresHumanDecision: loan.requiresHumanDecision !== false,
      },
      blockchain: {
        status: loan.blockchainStatus ?? null,
        eventId: loan.blockchainEventId ?? null,
        transactionId: loan.blockchainTxId ?? null,
        blockNumber: loan.blockchainBlockNumber ?? null,
        recordedAt: loan.blockchainRecordedAt ?? null,
      },
      timeline: [
        (loan.submittedAt ?? loan.createdAt)
          ? {
              event: 'SUBMITTED' as const,
              occurredAt: loan.submittedAt ?? loan.createdAt,
            }
          : null,
        loan.aiScoredAt
          ? {
              event: 'AI_SCORING_COMPLETED' as const,
              occurredAt: loan.aiScoredAt,
            }
          : null,
        loan.blockchainRecordedAt
          ? {
              event: 'BLOCKCHAIN_EVIDENCE_RECORDED' as const,
              occurredAt: loan.blockchainRecordedAt,
            }
          : null,
        loan.approvedAt
          ? { event: 'APPROVED' as const, occurredAt: loan.approvedAt }
          : null,
        loan.rejectedAt
          ? { event: 'REJECTED' as const, occurredAt: loan.rejectedAt }
          : null,
      ]
        .filter(
          (
            event,
          ): event is {
            event:
              | 'SUBMITTED'
              | 'AI_SCORING_COMPLETED'
              | 'BLOCKCHAIN_EVIDENCE_RECORDED'
              | 'APPROVED'
              | 'REJECTED';
            occurredAt: Date;
          } => Boolean(event),
        )
        .sort(
          (left, right) =>
            left.occurredAt.getTime() - right.occurredAt.getTime(),
        ),
    };
  }
}
