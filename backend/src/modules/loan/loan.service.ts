import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import type { TransactionClient } from '@infra/database/transaction/transaction-manager.service';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { Injectable } from '@nestjs/common';
import {
  BorrowerLoanListQueryDto,
  BorrowerLoanListResponse,
} from './dto/borrower-loan-list-query.dto';
import { CreateLoanDto } from './dto/create-loan.dto';
import { InvestorMarketplaceQueryDto } from './dto/investor-marketplace-query.dto';
import { LoanEligibilityResponse } from './dto/loan-eligibility.dto';
import { LoanProductResponse } from './dto/loan-product.dto';
import { RepaymentPreviewResponse } from './dto/repayment-preview.dto';
import {
  RejectLoanDto,
  StaffLoanReviewDetail,
  StaffLoanReviewQueryDto,
} from './dto/staff-loan-review.dto';
import { SubmitLoanDto } from './dto/submit-loan.dto';
import { LoanAiContext } from './loan-ai-context';
import { LoanApprovalPolicyService } from './loan-approval-policy.service';
import { LoanBorrowerQueryService } from './loan-borrower-query.service';
import { LoanDisbursementPolicyService } from './loan-disbursement-policy.service';
import { LoanDisbursementService } from './loan-disbursement.service';
import { LoanDraftService } from './loan-draft.service';
import { LoanEligibilityService } from './loan-eligibility.service';
import { LoanMarketplaceService } from './loan-marketplace.service';
import { LoanPayoffService } from './loan-payoff.service';
import { LoanPreviewService } from './loan-preview.service';
import { LoanProvisioningService } from './loan-provisioning.service';
import { LoanRecommendationService } from './loan-recommendation.service';
import { LoanRepaymentScheduleService } from './loan-repayment-schedule.service';
import { LoanRepaymentService } from './loan-repayment.service';
import { LoanReviewDecisionService } from './loan-review-decision.service';
import { LoanReviewDetailService } from './loan-review-detail.service';
import { LoanReviewQueriesService } from './loan-review-queries.service';
import { LoanScoringRecoveryService } from './loan-scoring-recovery.service';
import { AI_SCORING_RECOVERY_BATCH_SIZE } from './loan-scoring.constants';
import { LoanServicingService } from './loan-servicing.service';
import { LoanSubmissionService } from './loan-submission.service';
import { Loan } from './schemas/loan.schema';
export { calculateActualOutstandingPrincipal } from './loan-outstanding-principal';

@Injectable()
export class LoanService {
  constructor(
    private readonly loanPreview: LoanPreviewService,
    private readonly loanEligibility: LoanEligibilityService,
    private readonly loanDraft: LoanDraftService,
    private readonly loanSubmission: LoanSubmissionService,
    private readonly loanScoringRecovery: LoanScoringRecoveryService,
    private readonly loanApprovalPolicy: LoanApprovalPolicyService,
    private readonly aiContext: LoanAiContext,
    private readonly loanBorrowerQuery: LoanBorrowerQueryService,
    private readonly loanRepaymentSchedule: LoanRepaymentScheduleService,
    private readonly loanPayoff: LoanPayoffService,
    private readonly servicing: LoanServicingService,
    private readonly loanRepayment: LoanRepaymentService,
    private readonly reviewQueries: LoanReviewQueriesService,
    private readonly loanReviewDetail: LoanReviewDetailService,
    private readonly loanReviewDecision: LoanReviewDecisionService,
    private readonly loanRecommendation: LoanRecommendationService,
    private readonly market: LoanMarketplaceService,
    private readonly loanDisbursementPolicy: LoanDisbursementPolicyService,
    private readonly loanDisbursement: LoanDisbursementService,
    private readonly loanProvisioning: LoanProvisioningService,
  ) {}

  createDraft(borrowerId: string, input: CreateLoanDto) {
    return this.loanDraft.createDraft(borrowerId, input);
  }

  previewRepaymentFromInput(
    borrowerId: string,
    input: CreateLoanDto,
  ): Promise<RepaymentPreviewResponse> {
    return this.loanPreview.previewRepaymentFromInput(borrowerId, input);
  }
  confirmApplication(borrowerId: string, loanId: string) {
    return this.loanSubmission.confirmApplication(borrowerId, loanId);
  }

  submitApplication(borrowerId: string, input: CreateLoanDto) {
    return this.loanDraft.submitApplication(borrowerId, input);
  }

  submitLoan(borrowerId: string, draftId: string, input: SubmitLoanDto) {
    return this.loanSubmission.submitLoan(borrowerId, draftId, input);
  }

  executeAiScoring(loanStorageId: string): Promise<void> {
    return this.loanScoringRecovery.executeAiScoring(loanStorageId);
  }

  recoverPendingAiScorings(limit = AI_SCORING_RECOVERY_BATCH_SIZE): Promise<{
    pending: number;
    claimed: number;
    succeeded: number;
    retried: number;
    failed: number;
  }> {
    return this.loanScoringRecovery.recoverPendingAiScorings(limit);
  }
  requestAiRiskAssessment(
    loanPublicId: string,
    actor: AuthenticatedUser,
  ): Promise<StaffLoanReviewDetail> {
    return this.loanScoringRecovery.requestAiRiskAssessment(
      loanPublicId,
      actor,
    );
  }
  saveAutoApprovalSettings(value: Record<string, unknown>, staffId: string) {
    return this.loanApprovalPolicy.saveAutoApprovalSettings(value, staffId);
  }

  previewAutoApprovalBatch() {
    return this.loanApprovalPolicy.previewAutoApprovalBatch();
  }

  approveBatchByPolicy(
    loanIds: string[],
    policyVersion: string,
    staffId: string,
  ) {
    return this.loanApprovalPolicy.approveBatchByPolicy(
      loanIds,
      policyVersion,
      staffId,
    );
  }

  estimateMonthlyPaymentVnd(
    principal: number,
    annualRatePercent: number | null,
    termMonths: number,
  ): number | null {
    return this.aiContext.estimateMonthlyPaymentVnd(
      principal,
      annualRatePercent,
      termMonths,
    );
  }
  previewRepayment(
    borrowerId: string,
    draftId: string,
  ): Promise<RepaymentPreviewResponse> {
    return this.loanPreview.previewRepayment(borrowerId, draftId);
  }

  checkEligibility(borrowerId: string): Promise<LoanEligibilityResponse> {
    return this.loanEligibility.checkEligibility(borrowerId);
  }

  listProducts(borrowerId: string): Promise<LoanProductResponse[]> {
    return this.loanEligibility.listProducts(borrowerId);
  }

  listInvestmentProducts() {
    return this.loanEligibility.listInvestmentProducts();
  }

  provisionFineractLoan(loanId: string) {
    return this.loanProvisioning.provisionFineractLoan(loanId);
  }

  evaluateDisbursementPolicy(loanId: string, actorUserId = 'SYSTEM') {
    return this.loanDisbursementPolicy.evaluateDisbursementPolicy(
      loanId,
      actorUserId,
    );
  }

  approveDisbursement(loanId: string, staffUserId: string) {
    return this.loanDisbursementPolicy.approveDisbursement(loanId, staffUserId);
  }

  retryDisbursement(loanId: string, staffUserId: string) {
    return this.loanDisbursementPolicy.retryDisbursement(loanId, staffUserId);
  }

  disburseFineractLoan(loanId: string, staffUserId: string) {
    return this.loanDisbursement.disburseFineractLoan(loanId, staffUserId);
  }

  orchestrateFundedLoan(loanId: string, actorUserId = 'SYSTEM') {
    return this.loanDisbursementPolicy.orchestrateFundedLoan(
      loanId,
      actorUserId,
    );
  }

  reconcileLegacyDisbursementDecisions() {
    return this.loanDisbursementPolicy.reconcileLegacyDisbursementDecisions();
  }

  listMine(
    borrowerId: string,
    query: BorrowerLoanListQueryDto = new BorrowerLoanListQueryDto(),
  ): Promise<BorrowerLoanListResponse> {
    return this.loanBorrowerQuery.listMine(borrowerId, query);
  }

  recoverApplication(borrowerId: string, previewFingerprint: string) {
    return this.loanDraft.recoverApplication(borrowerId, previewFingerprint);
  }

  commitApplicationSubmissionAfterSignature(
    borrowerId: string,
    loanId: string,
    contract: Pick<Contract, 'id' | 'version' | 'documentHash'>,
    session?: TransactionClient,
  ): Promise<{ loan: Loan; transitioned: boolean }> {
    return this.loanSubmission.commitApplicationSubmissionAfterSignature(
      borrowerId,
      loanId,
      contract,
      session,
    );
  }

  finalizeApplicationSubmissionAfterSignature(
    loanId: string,
    borrowerId: string,
    transitioned: boolean,
  ) {
    return this.loanSubmission.finalizeApplicationSubmissionAfterSignature(
      loanId,
      borrowerId,
      transitioned,
    );
  }
  getBorrowerLoanDetail(borrowerId: string, loanId: string) {
    return this.loanBorrowerQuery.getBorrowerLoanDetail(borrowerId, loanId);
  }

  getOfficialRepaymentSchedule(loanId: string, borrowerId: string) {
    return this.loanRepaymentSchedule.getOfficialRepaymentSchedule(
      loanId,
      borrowerId,
    );
  }

  getRepaymentAmountForInstallment(
    loanId: string,
    borrowerId: string,
    installmentNumber: number,
  ) {
    return this.loanRepaymentSchedule.getRepaymentAmountForInstallment(
      loanId,
      borrowerId,
      installmentNumber,
    );
  }

  getPayoffQuote(loanId: string, borrowerId: string, transactionDate?: string) {
    return this.loanPayoff.getPayoffQuote(loanId, borrowerId, transactionDate);
  }

  syncLoanServicing(
    loanId: string,
    options: { recalculateDebt?: boolean } = {},
  ) {
    return this.servicing.syncLoanServicing(loanId, options);
  }

  syncOpenLoanServicing(ownsLease?: () => boolean) {
    return this.servicing.syncOpenLoanServicing(ownsLease);
  }

  recalculateBorrowerDebtGroup(
    borrowerId: string,
    groups?: Map<string, number | null>,
  ) {
    return this.servicing.recalculateBorrowerDebtGroup(borrowerId, groups);
  }

  repayFineractLoan(
    loanId: string,
    borrowerId: string,
    amount: number,
    clientIdempotencyKey: string,
    installmentNumber?: number,
    options: {
      mode?: 'INSTALLMENT' | 'FULL_PAYOFF';
      transactionDate?: string;
      quoteId?: string;
      settlement?: Record<string, any> | null;
      settlementInitiator?: 'BORROWER' | 'INVESTOR_REQUEST';
      beforeProviderSubmission?: () => Promise<void>;
    } = {},
  ) {
    return this.loanRepayment.repayFineractLoan(
      loanId,
      borrowerId,
      amount,
      clientIdempotencyKey,
      installmentNumber,
      options,
    );
  }

  scheduleForBorrower(borrowerId: string, loanId: string) {
    return this.loanRepaymentSchedule.scheduleForBorrower(borrowerId, loanId);
  }

  getReviewableLoans(query?: StaffLoanReviewQueryDto) {
    return this.reviewQueries.getReviewableLoans(query);
  }

  getLoanReviewSummary() {
    return this.reviewQueries.getLoanReviewSummary();
  }

  getLoanReviewDetail(
    loanId: string,
    actor?: AuthenticatedUser,
  ): Promise<StaffLoanReviewDetail> {
    return this.loanReviewDetail.getLoanReviewDetail(loanId, actor);
  }

  approveLoan(loanId: string, actor: AuthenticatedUser) {
    return this.loanReviewDecision.approveLoan(loanId, actor);
  }

  rejectLoan(
    loanId: string,
    actor: AuthenticatedUser,
    reason: string | RejectLoanDto,
  ) {
    return this.loanReviewDecision.rejectLoan(loanId, actor, reason);
  }

  openFunding(loanId: string, staffId: string) {
    return this.loanReviewDecision.openFunding(loanId, staffId);
  }

  marketplace(query?: InvestorMarketplaceQueryDto) {
    return this.market.marketplace(query);
  }
  getBorrowerCreditScoreForLoan(loanId: string) {
    return this.loanBorrowerQuery.getBorrowerCreditScoreForLoan(loanId);
  }

  regenerateAiRecommendation(loanId: string, staffId: string) {
    return this.loanRecommendation.regenerateAiRecommendation(loanId, staffId);
  }

  refreshPendingAiRecommendations(
    staffId: string,
    options?: { limit?: number; force?: boolean },
  ) {
    return this.loanRecommendation.refreshPendingAiRecommendations(
      staffId,
      options,
    );
  }
}
