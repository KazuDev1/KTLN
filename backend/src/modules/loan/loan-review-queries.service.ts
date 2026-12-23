import {
  applicationConsentFilter,
  hasApplicationConsent,
} from './application-consent';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import type { P2pCreditBand } from '@modules/credit-score/policies/credit-score.policy';
import { FineractService } from '@modules/fineract/fineract.service';
import { User } from '@modules/users/schemas/user.schema';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, type QueryFilter } from 'mongoose';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import {
  STAFF_LOAN_REVIEW_STATUSES,
  StaffLoanReviewListItem,
  StaffLoanReviewQueryDto,
} from './dto/staff-loan-review.dto';
import { verifiedDebtGroup } from './loan-debt-group';
import { LoanDisbursementGuardsService } from './loan-disbursement-guards.service';
import {
  disbursementSummary,
  reviewRating,
  toReviewNumber,
} from './loan-review-summary';
import {
  isLoanReviewReady,
  LOAN_REVIEW_FILTER,
  SUBMITTED_APPLICATION_FILTER,
} from './loan-review.policy';
import {
  LOAN_DUE_SERVICING_STATUSES,
  LOAN_SERVICING_STATUSES,
  servicingSnapshotFreshnessCutoff,
  upcomingDueWindow,
} from './loan-servicing-snapshot';
import { LOAN_STATUS_GROUPS } from './loan-status-group';
import { Loan } from './schemas/loan.schema';

@Injectable()
export class LoanReviewQueriesService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(BorrowerProfile.name)
    private readonly borrowerProfiles: Model<BorrowerProfile>,
    private readonly fineract: FineractService,
    private readonly creditScore: CreditScoreService,
    private readonly loanDisbursementGuards: LoanDisbursementGuardsService,
  ) {}

  private readonly reviewListStatuses = STAFF_LOAN_REVIEW_STATUSES;

  private needsHumanReviewConditions(): QueryFilter<Loan>[] {
    return [
      SUBMITTED_APPLICATION_FILTER,
      applicationConsentFilter,
      {
        $or: [
          { requiresHumanDecision: true },
          { requiresHumanDecision: { $exists: false } },
        ],
      },
      {
        $or: [
          { decisionOutcome: 'PENDING' },
          { decisionOutcome: null },
          { decisionOutcome: { $exists: false } },
        ],
      },
    ];
  }

  private needsHumanReviewFilter(): QueryFilter<Loan> {
    return {
      $and: this.needsHumanReviewConditions(),
    };
  }

  async mapReviewItems(
    loans: Loan[],
    productNames = new Map<string, string | null>(),
    activeBands?: readonly P2pCreditBand[],
  ): Promise<StaffLoanReviewListItem[]> {
    const bands = activeBands ?? (await this.creditScore.getActiveBands());
    const borrowerIds = [
      ...new Set(loans.map((loan) => loan.borrowerId).filter(Boolean)),
    ];
    const [users, profiles] = await Promise.all([
      borrowerIds.length
        ? this.users
            .find({ id: { $in: borrowerIds } })
            .select('id fullName status ekycStatus')
            .lean()
            .exec()
        : Promise.resolve([]),
      borrowerIds.length
        ? this.borrowerProfiles
            .find({ userId: { $in: borrowerIds } })
            .select('userId creditScore debtGroup debtGroupVerificationPending')
            .lean()
            .exec()
        : Promise.resolve([]),
    ]);
    const userById = new Map(users.map((user) => [user.id, user]));
    const profileByUserId = new Map(
      profiles.map((profile) => [profile.userId, profile]),
    );

    return loans.map((loan) => {
      const user = userById.get(loan.borrowerId);
      const profile = profileByUserId.get(loan.borrowerId);
      const creditScore = toReviewNumber(profile?.creditScore);
      const hasAiResult = loan.aiScoringStatus === 'COMPLETED';
      return {
        id: String(loan.id),
        referenceCode: loan.referenceCode ?? null,
        cancellationReason: loan.cancellationReason ?? null,
        borrower: {
          id: String(loan.borrowerId),
          fullName: user?.fullName ?? '—',
          status: user?.status ?? null,
          ekycStatus: user?.ekycStatus ?? null,
          creditScore,
          creditRating: reviewRating(creditScore, bands),
          debtGroup: verifiedDebtGroup(profile),
        },
        amount: toReviewNumber(loan.amount) ?? 0,
        currency: loan.currency ?? null,
        termMonths: Number(loan.termMonths ?? 0),
        purpose: loan.purpose ?? '',
        loanProductId: Number(loan.loanProductId),
        repaymentType:
          loan.repaymentType ??
          (Number(loan.expectedNumberOfRepayments) === 1
            ? 'BULLET'
            : 'INSTALLMENT'),
        product: {
          id: Number(loan.loanProductId),
          name: productNames.get(String(loan.loanProductId)) ?? null,
        },
        status: loan.status,
        applicationStep: loan.applicationStep ?? null,
        fundingStartedAt: loan.fundingStartedAt ?? null,
        rescheduleCount: loan.rescheduleCount ?? 0,
        contractFlowVersion: loan.contractFlowVersion ?? 1,
        applicationConsentAt: loan.applicationConsentAt,
        signingStatus: loan.signingStatus,
        applicationSignatureStatus:
          loan.applicationSignatureStatus ?? 'PENDING',
        aiScoringStatus: loan.aiScoringStatus ?? null,
        aiRiskScore: hasAiResult ? toReviewNumber(loan.aiRiskScore) : null,
        aiProbabilityOfDefault: hasAiResult
          ? toReviewNumber(loan.aiProbabilityOfDefault)
          : null,
        aiRiskLevel: hasAiResult ? (loan.aiRiskLevel ?? null) : null,
        aiRecommendation: hasAiResult ? (loan.aiRecommendation ?? null) : null,
        createdAt: loan.createdAt ?? null,
        submittedAt: loan.submittedAt ?? loan.createdAt ?? null,
        reviewReady:
          hasApplicationConsent(loan) &&
          isLoanReviewReady(loan) &&
          loan.requiresHumanDecision !== false,
        reviewedAt: loan.approvedAt ?? loan.rejectedAt ?? null,
        decisionMode: loan.decisionMode ?? null,
        decisionOutcome: loan.decisionOutcome ?? null,
        decisionSource: loan.decisionSource ?? null,
        decisionReasons: Array.isArray(loan.decisionReasons)
          ? loan.decisionReasons
          : [],
        // Legacy review records do not have this field. Treat them as
        // human-review candidates until a policy decision explicitly sets it
        // to false; otherwise the detail screen would disable the only valid
        // staff action for those records.
        requiresHumanDecision: loan.requiresHumanDecision !== false,
        disbursement: disbursementSummary(loan),
      };
    });
  }

  async getReviewableLoans(query?: StaffLoanReviewQueryDto) {
    // Keep the service's old direct-call shape for internal callers while the
    // staff controller always supplies the paginated query DTO.
    if (!query) {
      return this.loans
        .find({
          ...LOAN_REVIEW_FILTER,
          $or: [
            { requiresHumanDecision: true },
            { requiresHumanDecision: { $exists: false } },
          ],
        })
        .select(
          'contractFlowVersion signingStatus applicationConsentAt applicationSignatureStatus borrowerId amount termMonths purpose loanProductId status applicationStep fundingStartedAt rescheduleCount aiRiskScore aiProbabilityOfDefault aiRiskLevel aiRecommendation createdAt disbursementDecisionMode disbursementApprovalStatus disbursementStatus disbursementThresholdSnapshot disbursementPolicyVersion disbursementApprovedBy disbursementApprovedAt disbursementAutoApprovedAt disbursementDecisionEvaluatedAt disbursementStartedAt disbursedAt disbursementFailureCode disbursementLastAttemptAt fineractLoanId fineractProvisioningStatus fineractDisbursementStatus fineractPayoutStatus fundedOrchestrationFailureCode',
        )
        .lean()
        .exec();
    }
    const bands = await this.creditScore.getActiveBands();
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const reviewScope = query.reviewScope ?? 'NEEDS_REVIEW';
    const needsHumanReviewConditions = this.needsHumanReviewConditions();
    const filter: QueryFilter<Loan> = query.status
      ? { status: query.status as Loan['status'] }
      : {};
    if (reviewScope === 'NEEDS_REVIEW') {
      filter.$and = [...needsHumanReviewConditions];
    } else if (reviewScope !== 'ALL') {
      filter.decisionMode = reviewScope;
    }
    if (query.aiRiskLevel) {
      filter.aiRiskLevel = query.aiRiskLevel;
      filter.aiScoringStatus = 'COMPLETED';
    }
    if (query.repaymentStatus) {
      filter.repaymentStatus = query.repaymentStatus as Loan['repaymentStatus'];
    }
    const analyticsConditions: QueryFilter<Loan>[] = [];
    if (query.statusGroup) {
      analyticsConditions.push({
        status: { $in: [...LOAN_STATUS_GROUPS[query.statusGroup]] },
      });
    }
    if (query.lifecycle === 'APPLICATION') {
      analyticsConditions.push({
        $or: [
          { status: 'APPLICATION' },
          { status: { $in: ['FUNDING', 'STOPPED'] }, fundingStartedAt: null },
        ],
      });
    } else if (query.lifecycle === 'PORTFOLIO') {
      analyticsConditions.push({
        $or: [
          { status: { $in: ['FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED'] } },
          {
            status: { $in: ['FUNDING', 'STOPPED'] },
            fundingStartedAt: { $ne: null },
          },
        ],
      });
    }
    if (query.reviewReadyOnly === 'true')
      analyticsConditions.push({
        ...SUBMITTED_APPLICATION_FILTER,
        $and: [applicationConsentFilter],
      });
    if (query.overdueOnly === 'true')
      analyticsConditions.push({
        status: { $in: ['ACTIVE', 'OVERDUE'] },
        overdueDays: { $gt: 0 },
      });
    if (query.servicingOverdueOnly === 'true')
      analyticsConditions.push({
        status: { $in: [...LOAN_SERVICING_STATUSES] },
        servicingScheduleAvailable: true,
        servicingScheduleSyncedAt: {
          $gte: servicingSnapshotFreshnessCutoff(),
        },
        $or: [{ overdueDays: { $gt: 0 } }, { status: 'OVERDUE' }],
      });
    if (query.upcomingDueOnly === 'true') {
      const dueWindow = upcomingDueWindow();
      analyticsConditions.push({
        status: { $in: [...LOAN_DUE_SERVICING_STATUSES] },
        servicingScheduleAvailable: true,
        servicingScheduleSyncedAt: {
          $gte: servicingSnapshotFreshnessCutoff(),
        },
        nextInstallmentDueAt: {
          $gte: dueWindow.start,
          $lt: dueWindow.endExclusive,
        },
        $or: [{ overdueDays: { $lte: 0 } }, { overdueDays: null }],
      });
    }
    if (query.fundingDeadlineDays === '3')
      analyticsConditions.push({
        status: 'FUNDING',
        fundingExpiresAt: {
          $ne: null,
          $lte: new Date(Date.now() + 3 * 86400000),
        },
      });
    if (analyticsConditions.length)
      filter.$and = [...(filter.$and ?? []), ...analyticsConditions];
    if (query.loanProductId) filter.loanProductId = query.loanProductId;
    if (query.fromDate || query.toDate) {
      const submittedAt: Record<string, Date> = {};
      if (query.fromDate) submittedAt.$gte = new Date(query.fromDate);
      if (query.toDate) {
        const exclusiveEnd = new Date(query.toDate);
        exclusiveEnd.setUTCDate(exclusiveEnd.getUTCDate() + 1);
        submittedAt.$lt = exclusiveEnd;
      }
      filter.submittedAt = submittedAt;
    }
    if (query.search?.trim()) {
      const escaped = query.search
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const matchingUsers = await this.users
        .find({ fullName: { $regex: escaped, $options: 'i' } })
        .select('id')
        .lean()
        .exec();
      filter.$and = [
        ...(filter.$and ?? []),
        {
          $or: [
            { id: { $regex: escaped, $options: 'i' } },
            { referenceCode: { $regex: escaped, $options: 'i' } },
            { borrowerId: { $in: matchingUsers.map((user) => user.id) } },
          ],
        },
      ];
    }
    if (query.creditRating) {
      const band = bands.find((item) => item.rating === query.creditRating);
      if (!band) filter.borrowerId = { $in: [] };
      if (band) {
        const matchingProfiles = await this.borrowerProfiles
          .find({
            creditScore: { $gte: band.minimumScore, $lte: band.maximumScore },
          })
          .select('userId')
          .lean()
          .exec();
        filter.borrowerId = {
          $in: matchingProfiles.map((profile) => profile.userId),
        };
      }
    }
    const sortField = query.sortBy ?? 'submittedAt';
    const sortDirection = query.sortOrder === 'asc' ? 1 : -1;
    const reviewQuery = this.loans
      .find(filter)
      .select(
        'id contractFlowVersion signingStatus applicationConsentAt referenceCode cancellationReason borrowerId amount currency fundedAmount receivingAccountId applicationSignatureStatus signedApplicationContractHash termMonths purpose loanProductId status applicationStep fundingStartedAt rescheduleCount aiScoringStatus aiScoringFailureCode aiScoringFailureCategory aiRiskScore aiProbabilityOfDefault aiRiskLevel aiRecommendation submittedAt createdAt approvedAt rejectedAt decisionMode decisionOutcome decisionSource decisionReasons decisionPolicyVersion decisionPolicySnapshot decisionEvaluatedAt decisionDecidedAt requiresHumanDecision disbursementDecisionMode disbursementApprovalStatus disbursementStatus disbursementThresholdSnapshot disbursementPolicyVersion disbursementApprovedBy disbursementApprovedAt disbursementAutoApprovedAt disbursementDecisionEvaluatedAt disbursementStartedAt disbursedAt disbursementFailureCode disbursementLastAttemptAt fineractLoanId fineractProvisioningStatus fineractDisbursementStatus fineractPayoutStatus fundedOrchestrationFailureCode',
      );
    if (typeof reviewQuery.sort === 'function')
      reviewQuery.sort({ [sortField]: sortDirection, _id: -1 });
    if (typeof reviewQuery.skip === 'function')
      reviewQuery.skip((page - 1) * limit);
    if (typeof reviewQuery.limit === 'function') reviewQuery.limit(limit);
    if (typeof reviewQuery.lean === 'function') reviewQuery.lean();
    const reviewExecution =
      typeof reviewQuery.exec === 'function' ? reviewQuery.exec() : reviewQuery;
    const countQuery = this.loans.countDocuments(filter);
    const countExecution =
      typeof countQuery?.exec === 'function' ? countQuery.exec() : countQuery;
    const [total, loans, products] = await Promise.all([
      countExecution,
      reviewExecution,
      Promise.resolve().then(() => this.fineract.listLoanProducts()),
    ]);
    const productNames = new Map(
      products.map((product) => [String(product.id), product.name ?? null]),
    );
    let items = await this.mapReviewItems(loans, productNames, bands);
    items = await Promise.all(
      items.map(async (item, index) => {
        const loan = loans[index];
        const needsGuardEvaluation = Boolean(
          loan?.status === 'FUNDED' &&
          (loan.disbursementDecisionMode === 'MANUAL' ||
            loan.disbursementDecisionMode == null) &&
          (loan.disbursementApprovalStatus === 'PENDING' ||
            loan.disbursementApprovalStatus == null),
        );
        if (!needsGuardEvaluation) return item;

        const guards = await this.loanDisbursementGuards
          .disbursementGuards(loan)
          .catch(() => null);
        return {
          ...item,
          disbursement: disbursementSummary(loan, guards),
        };
      }),
    );
    return {
      items,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      productOptions: products
        .filter((product) => product.id != null)
        .map((product) => ({
          id: Number(product.id),
          name: product.name ?? `#${product.id}`,
        })),
    };
  }

  async getLoanReviewSummary() {
    const statuses = this.reviewListStatuses;
    const needsReviewCountQuery = this.loans.countDocuments(
      this.needsHumanReviewFilter(),
    );
    const needsReviewCountExecution =
      typeof needsReviewCountQuery?.exec === 'function'
        ? needsReviewCountQuery.exec()
        : needsReviewCountQuery;
    const totalCountQuery = this.loans.countDocuments({});
    const totalCountExecution =
      typeof totalCountQuery?.exec === 'function'
        ? totalCountQuery.exec()
        : totalCountQuery;
    const [needsHumanReview, totalLoans, totals] = await Promise.all([
      needsReviewCountExecution,
      totalCountExecution,
      Promise.all(
        statuses.map(async (status) => {
          const countQuery = this.loans.countDocuments({
            status: status,
          });
          const count =
            typeof countQuery?.exec === 'function'
              ? await countQuery.exec()
              : await countQuery;
          return [status, Number(count) || 0] as const;
        }),
      ),
    ]);
    return {
      total: Number(totalLoans) || 0,
      needsHumanReview: Number(needsHumanReview) || 0,
      ...Object.fromEntries(totals),
    } as Record<
      (typeof statuses)[number] | 'needsHumanReview' | 'total',
      number
    >;
  }
}
