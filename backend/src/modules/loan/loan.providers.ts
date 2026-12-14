import { LoanAiContext } from './loan-ai-context';
import { LoanApprovalPolicyService } from './loan-approval-policy.service';
import { LoanBorrowerQueryService } from './loan-borrower-query.service';
import { LoanDraftService } from './loan-draft.service';
import { LoanEligibilityService } from './loan-eligibility.service';
import { LoanMarketplaceService } from './loan-marketplace.service';
import { LoanPayoffService } from './loan-payoff.service';
import { LoanPreviewService } from './loan-preview.service';
import { LoanRecommendationService } from './loan-recommendation.service';
import { LoanRepaymentScheduleService } from './loan-repayment-schedule.service';
import { LoanRepaymentService } from './loan-repayment.service';
import { LoanReviewDecisionService } from './loan-review-decision.service';
import { LoanReviewDetailService } from './loan-review-detail.service';
import { LoanReviewQueriesService } from './loan-review-queries.service';
import { LoanScoringRecoveryService } from './loan-scoring-recovery.service';
import { LoanScoringService } from './loan-scoring.service';
import { LoanServicingService } from './loan-servicing.service';
import { LoanSnapshotsService } from './loan-snapshots.service';
import { LoanSubmissionService } from './loan-submission.service';
export const LOAN_PROVIDERS = [
  LoanPreviewService,
  LoanEligibilityService,
  LoanDraftService,
  LoanSubmissionService,
  LoanScoringRecoveryService,
  LoanScoringService,
  LoanApprovalPolicyService,
  LoanAiContext,
  LoanBorrowerQueryService,
  LoanRepaymentScheduleService,
  LoanPayoffService,
  LoanServicingService,
  LoanRepaymentService,
  LoanReviewQueriesService,
  LoanReviewDetailService,
  LoanReviewDecisionService,
  LoanRecommendationService,
  LoanMarketplaceService,
  LoanSnapshotsService,
];
