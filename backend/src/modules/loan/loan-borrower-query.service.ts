import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decimalToSafeNumber } from '@common/utils/decimal.util';
import type { FineractLoanProduct } from '@integrations/integration.types';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import { FinancialMovement } from '@modules/financial-movement/schemas/financial-movement.schema';
import { FineractService } from '@modules/fineract/fineract.service';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { borrowerLoanQuery } from '@modules/loan/borrower-loan.repository';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { User } from '@modules/users/schemas/user.schema';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { overdueObligationSemantics } from './borrower-obligation-semantics';
import {
  BorrowerLoanListQueryDto,
  BorrowerLoanListResponse,
} from './dto/borrower-loan-list-query.dto';
import { deriveLoanCompletionType } from './loan-completion';
import { toReviewNumber } from './loan-review-summary';
import { LOAN_SERVICING_STATUSES } from './loan-servicing-snapshot';
import { OverdueServicingService } from './overdue-servicing.service';
import { safeMoney } from './repayment-schedule';
import type { DefaultDebtSnapshot } from './schemas/loan.schema';
import { Loan } from './schemas/loan.schema';
@Injectable()
export class LoanBorrowerQueryService {
  private readonly logger = new Logger(LoanBorrowerQueryService.name);
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @Optional()
    @InjectModel(Investment.name)
    private readonly investmentModel: Model<Investment> | undefined,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    private readonly fineract: FineractService,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @Inject(OverdueServicingService)
    @Optional()
    private readonly overdueServicing: OverdueServicingService | undefined,
    @Optional()
    @InjectModel(FinancialMovement.name)
    private readonly financialMovementModel:
      Model<FinancialMovement> | undefined,
    private readonly creditScore: CreditScoreService,
  ) {}

  async listMine(
    borrowerId: string,
    query: BorrowerLoanListQueryDto = new BorrowerLoanListQueryDto(),
  ): Promise<BorrowerLoanListResponse> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const filter: Record<string, unknown> = { borrowerId };
    if (query.status) filter.status = query.status;
    else if (query.servicingOnly === 'true')
      filter.status = { $in: [...LOAN_SERVICING_STATUSES] };

    const skip = (page - 1) * limit;
    const baseItemsQuery: any = this.loans.find(filter);
    const itemsQuery: any = (
      typeof baseItemsQuery?.select === 'function'
        ? baseItemsQuery.select(
            '-aiModelVersion -aiScoredAt -aiScoringStatus -aiScoringFailureCode -aiScoringMissingInputs',
          )
        : baseItemsQuery
    )
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit);
    const countQuery: any = this.loans.countDocuments(filter);
    const [items, totalItems] = await Promise.all([
      itemsQuery.exec(),
      countQuery.exec(),
    ]);
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);

    return {
      items,
      pagination: {
        page,
        limit,
        totalItems,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
      },
    };
  }

  /**
   * Returns the complete borrower-facing snapshot for one loan.
   *
   * The list endpoint is intentionally small, while the detail screen needs
   * the accepted terms, lifecycle dates, immutable preview snapshot and the
   * sanitized AI decision fields used by the borrower-facing assessment card.
   * Always scope this query by borrowerId so a borrower cannot inspect another
   * user's loan by changing the route parameter. Internal scoring provenance,
   * staff identity and core-banking mapping fields are not part of the mobile
   * contract.
   */
  async getBorrowerLoanDetail(borrowerId: string, loanId: string) {
    const query = borrowerLoanQuery(this.loans, loanId, borrowerId);
    const selectedQuery =
      typeof query?.select === 'function'
        ? query.select(
            '-borrowerId -approvedBy -rejectedBy -fineractLoanId -fineractLoanAccountNo -fineractProvisioningStatus -fineractProvisioningAttemptAt -fineractProvisionedAt -fineractDisbursementStatus -fineractDisbursementAttemptAt -draftCreationFingerprint -blockchainTxId -receivingAccountId',
          )
        : query;
    const loan =
      typeof selectedQuery?.exec === 'function'
        ? await selectedQuery.exec()
        : await selectedQuery;

    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }

    const investments = this.investmentModel
      ? await this.investmentModel
          .find({
            loanId: loan.id,
            status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED'] },
          })
          .select('investorId amount')
          .lean()
          .exec()
      : [];
    const contributionTotals = new Map<string, number>();
    for (const investment of investments) {
      const amount = decimalToSafeNumber(investment.amount);
      const investorId = investment.investorId;
      contributionTotals.set(
        investorId,
        (contributionTotals.get(investorId) ?? 0) + amount,
      );
    }
    const contributors =
      contributionTotals.size > 0
        ? await this.users
            .find({ id: { $in: [...contributionTotals.keys()] } })
            .select('id fullName')
            .lean()
            .exec()
        : [];
    const namesById = new Map(
      contributors.map(({ id, fullName }) => [id, fullName]),
    );
    const fundingContributors = [...contributionTotals].map(([id, amount]) => ({
      displayName: namesById.get(id) ?? null,
      amount,
    }));

    const fundedContractQuery: any = this.contracts.findOne({
      loanId: loan.id,
      type: 'LOAN',
      $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }],
    });
    const fundedContract =
      typeof fundedContractQuery?.select === 'function'
        ? await fundedContractQuery.select('id status signedAt').lean().exec()
        : typeof fundedContractQuery?.exec === 'function'
          ? await fundedContractQuery.exec()
          : fundedContractQuery;

    let loanProductName: string | null = null;
    try {
      const products = await this.fineract.listLoanProducts();
      loanProductName =
        products.find(
          (product: FineractLoanProduct) =>
            String(product.id) === String(loan.loanProductId),
        )?.name ?? null;
    } catch {
      // The stored loan terms remain the source of truth for this screen. A
      // temporary Fineract product-list outage must not hide loan details.
    }

    let repaymentEvidence = deriveLoanCompletionType(null);
    // Re-read the private provider ID; never expose it in the borrower response.
    const evidenceLoan = await borrowerLoanQuery(
      this.loans,
      loanId,
      borrowerId,
    ).exec();
    if (evidenceLoan?.fineractLoanId) {
      try {
        const [core, payments, transactions] = await Promise.all([
          this.fineract.getLoan(evidenceLoan.fineractLoanId),
          this.payments
            .find({ loanId, type: 'REPAYMENT', status: 'COMPLETED' })
            .lean()
            .exec(),
          this.fineract.listLoanTransactions(evidenceLoan.fineractLoanId),
        ]);
        const projection =
          this.overdueServicing && core
            ? await this.overdueServicing
                .project(evidenceLoan, core)
                .catch(() => null)
            : null;
        repaymentEvidence = deriveLoanCompletionType(
          core ? { ...core, transactions } : null,
          payments,
          projection?.installments,
        );
      } catch {
        this.logger.warn('Repayment history unavailable for [redacted]');
      }
    }
    const publicLoan = typeof loan.toJSON === 'function' ? loan.toJSON() : loan;
    const borrowerLoan: Partial<typeof publicLoan> = { ...publicLoan };
    const storedDefaultSnapshot = publicLoan.defaultDebtSnapshot as
      (DefaultDebtSnapshot & Record<string, unknown>) | null | undefined;
    const defaultSnapshot = storedDefaultSnapshot
      ? {
          obligation: overdueObligationSemantics({
            normalInterest: safeMoney(
              storedDefaultSnapshot.interestOutstanding ??
                storedDefaultSnapshot.normalInterestOutstanding,
            ),
            // Historical default snapshots do not identify the overdue principal subset.
            overduePrincipal: null,
            unpaidDueInterest: safeMoney(
              storedDefaultSnapshot.interestOutstanding ??
                storedDefaultSnapshot.normalInterestOutstanding,
            ),
            overdueChargeTotal: safeMoney(
              storedDefaultSnapshot.accumulatedPenaltyUntilDefault ??
                safeMoney(storedDefaultSnapshot.overdueInterestOutstanding) +
                  safeMoney(storedDefaultSnapshot.penaltyOutstanding),
            ),
          }),
          defaultedAt:
            storedDefaultSnapshot.defaultedAt ?? publicLoan.defaultedAt ?? null,
          dpdAtDefault: Number(storedDefaultSnapshot.dpdAtDefault ?? 0) || null,
          principalOutstanding: safeMoney(
            storedDefaultSnapshot.principalOutstanding,
          ),
          interestOutstanding: safeMoney(
            storedDefaultSnapshot.interestOutstanding ??
              storedDefaultSnapshot.normalInterestOutstanding,
          ),
          penaltyOutstanding: safeMoney(
            storedDefaultSnapshot.accumulatedPenaltyUntilDefault ??
              safeMoney(storedDefaultSnapshot.overdueInterestOutstanding) +
                safeMoney(storedDefaultSnapshot.penaltyOutstanding),
          ),
          feeOutstanding: safeMoney(
            storedDefaultSnapshot.feeOutstanding ??
              storedDefaultSnapshot.unpaidFees,
          ),
          totalOutstanding: safeMoney(
            storedDefaultSnapshot.totalOutstanding ??
              storedDefaultSnapshot.totalDebtAtDefault,
          ),
        }
      : null;
    // Keep internal policy/debug fields out of the borrower contract. The
    // normalized objects below contain only borrower-safe explanations.
    delete borrowerLoan.decisionReasons;
    delete borrowerLoan.decisionPolicyVersion;
    delete borrowerLoan.decisionPolicySnapshot;
    delete borrowerLoan.decisionSource;
    delete borrowerLoan.decisionEvaluatedAt;
    delete borrowerLoan.decisionDecidedAt;
    delete borrowerLoan.decisionMode;
    delete borrowerLoan.decisionOutcome;
    delete borrowerLoan.requiresHumanDecision;
    delete borrowerLoan.overduePolicySnapshot;
    delete borrowerLoan.overdueAccrualEffectiveAt;
    delete borrowerLoan.penaltyRuleVersion;
    delete borrowerLoan.legalPolicyVersion;
    delete borrowerLoan.creditPenaltyRuleVersion;
    delete borrowerLoan.aiRiskScore;
    delete borrowerLoan.aiProbabilityOfDefault;
    delete borrowerLoan.aiRiskLevel;
    delete borrowerLoan.aiRecommendation;
    delete borrowerLoan.aiModelVersion;
    delete borrowerLoan.aiScoredAt;
    delete borrowerLoan.aiScoringStatus;
    delete borrowerLoan.aiScoringFailureCode;
    delete borrowerLoan.aiScoringFailureCategory;
    delete borrowerLoan.aiScoringAttemptCount;
    delete borrowerLoan.aiScoringLastAttemptAt;
    delete borrowerLoan.aiScoringNextRetryAt;
    delete borrowerLoan.aiScoringMissingInputs;
    delete borrowerLoan.aiPredictedStatus;
    delete borrowerLoan.rejectionReason;
    const scoringStatus = publicLoan.aiScoringStatus ?? 'NOT_STARTED';
    const riskLevel =
      typeof publicLoan.aiRiskLevel === 'string'
        ? publicLoan.aiRiskLevel.toUpperCase()
        : null;
    const borrowerDescription =
      riskLevel === 'LOW'
        ? 'Mức rủi ro tín dụng của khoản vay được đánh giá ở mức thấp.'
        : riskLevel === 'MEDIUM'
          ? 'Mức rủi ro tín dụng của khoản vay được đánh giá ở mức trung bình.'
          : riskLevel === 'HIGH'
            ? 'Mức rủi ro tín dụng của khoản vay được đánh giá ở mức cao.'
            : scoringStatus === 'RUNNING' || scoringStatus === 'PROCESSING'
              ? 'Khoản vay đang được đánh giá tín dụng.'
              : scoringStatus === 'RETRY_REQUIRED' || scoringStatus === 'FAILED'
                ? 'Không thể đánh giá tự động cho khoản vay này.'
                : null;
    const firstRepaymentDate =
      (
        publicLoan.acceptedRepaymentPreview?.installments as
          { dueDate?: string }[] | undefined
      )?.[0]?.dueDate ?? null;
    const fundingStartedAt =
      publicLoan.fundingStartedAt ?? publicLoan.approvedAt ?? null;
    let disbursedAt =
      publicLoan.disbursedAt ?? publicLoan.actualDisbursementDate ?? null;
    const fundingDay = fundingStartedAt
      ? new Date(fundingStartedAt).toISOString().slice(0, 10)
      : null;
    if (
      fundingDay &&
      disbursedAt &&
      new Date(disbursedAt).toISOString().slice(0, 10) < fundingDay
    ) {
      const payout = await this.financialMovementModel
        ?.findOne({
          loanId: String(publicLoan.id),
          type: 'BORROWER_DISBURSEMENT',
          status: 'COMPLETED',
          completedAt: { $gte: fundingStartedAt },
        })
        .select('completedAt -_id')
        .lean()
        .exec();
      disbursedAt = payout?.completedAt ?? null;
    }
    const journey = {
      submittedAt: publicLoan.submittedAt ?? publicLoan.createdAt ?? null,
      assessedAt:
        publicLoan.aiScoredAt ?? publicLoan.decisionEvaluatedAt ?? null,
      fundingStartedAt,
      fundedAt: publicLoan.fundedAt ?? fundedContract?.signedAt ?? null,
      disbursedAt,
      activatedAt:
        publicLoan.activatedAt ??
        publicLoan.actualDisbursementDate ??
        publicLoan.disbursedAt ??
        null,
      repaymentDate: firstRepaymentDate,
      settledAt: publicLoan.settledAt ?? null,
    };
    return {
      ...borrowerLoan,
      ...repaymentEvidence,
      defaultSnapshot,
      fundedContractId: fundedContract?.id ?? null,
      fundedContractStatus: fundedContract?.status ?? null,
      fundedContractSignedAt: fundedContract?.signedAt ?? null,
      loanProductName,
      journey,
      fundingContributors,
      aiAssessment: {
        status: scoringStatus,
        probabilityOfDefault: toReviewNumber(publicLoan.aiProbabilityOfDefault),
        riskLevel,
        score: toReviewNumber(publicLoan.aiRiskScore),
        borrowerDescription,
        assessedAt: publicLoan.aiScoredAt ?? null,
      },
    };
  }

  async getBorrowerCreditScoreForLoan(loanId: string) {
    const loan = await this.loans
      .findOne({ id: loanId })
      .select('borrowerId')
      .lean()
      .exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }
    return this.creditScore.getCreditSummary(loan.borrowerId);
  }
}
