import { decimalToScaledInteger } from '@common/utils/decimal.util';
import type { StaffLoanDisbursementSummary } from './dto/staff-loan-review.dto';
import type { P2pCreditBand } from '@modules/credit-score/policies/credit-score.policy';

export function toReviewNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function reviewRating(
  score: number | null,
  bands: readonly P2pCreditBand[],
): string | null {
  if (score === null) return null;
  return (
    bands.find(
      (band) => score >= band.minimumScore && score <= band.maximumScore,
    )?.rating ?? null
  );
}

export function disbursementSummary(
  loan: any,
  guards?: StaffLoanDisbursementSummary['guards'] | null,
): StaffLoanDisbursementSummary {
  const displayGuards = guards ?? {
    fullyFunded: Boolean(
      loan.amount != null &&
      loan.fundedAmount != null &&
      decimalToScaledInteger(loan.fundedAmount) ===
        decimalToScaledInteger(loan.amount),
    ),
    finalAgreementFinalized: false,
    borrowerSignatureExists: false,
    investorAcceptancesComplete: false,
    committedInvestmentAmount: 0,
    custodyAmount: 0,
    custodyBackingValid: false,
    settlementBackingValid: false,
    borrowerSavingsAccountExists: false,
    ready: false,
  };
  const approvalStatus = loan.disbursementApprovalStatus ?? null;
  const status =
    loan.disbursementStatus ?? (loan.status === 'FUNDED' ? 'PENDING' : null);
  const operationalStatus = operationalDisbursementStatus(loan, status);
  return {
    decisionMode: loan.disbursementDecisionMode ?? null,
    approvalStatus,
    status,
    operationalStatus,
    amount: toReviewNumber(loan.amount) ?? 0,
    thresholdSnapshot: toReviewNumber(loan.disbursementThresholdSnapshot),
    policyVersion: loan.disbursementPolicyVersion ?? null,
    approvedBy: loan.disbursementApprovedBy ?? null,
    approvedAt: loan.disbursementApprovedAt ?? null,
    autoApprovedAt: loan.disbursementAutoApprovedAt ?? null,
    decisionEvaluatedAt: loan.disbursementDecisionEvaluatedAt ?? null,
    startedAt: loan.disbursementStartedAt ?? null,
    disbursedAt: loan.disbursedAt ?? null,
    failureCode: loan.disbursementFailureCode ?? null,
    lastAttemptAt: loan.disbursementLastAttemptAt ?? null,
    failureStage:
      status === 'FAILED' || status === 'RECONCILIATION_REQUIRED'
        ? ['PROCESSING', 'FAILED', 'RECONCILIATION_REQUIRED'].includes(
            loan.fineractPayoutStatus,
          )
          ? 'PAYOUT'
          : ['DISBURSING', 'FAILED', 'RECONCILIATION_REQUIRED'].includes(
                loan.fineractDisbursementStatus,
              )
            ? 'CORE_DISBURSEMENT'
            : !loan.fineractLoanId &&
                ['PROVISIONING', 'FAILED'].includes(
                  loan.fineractProvisioningStatus,
                )
              ? 'CORE_PROVISIONING'
              : null
        : null,
    orchestrationStatus: loan.fundedOrchestrationStatus ?? null,
    orchestrationStep: loan.fundedOrchestrationStep ?? null,
    orchestrationAttemptAt: loan.fundedOrchestrationAttemptAt ?? null,
    orchestrationRetryCount: loan.fundedOrchestrationRetryCount ?? 0,
    orchestrationFailureCode: loan.fundedOrchestrationFailureCode ?? null,
    // Retained for old clients, never exposed as an active action.
    canApprove: false,
    canRetry: Boolean(
      loan.status === 'FUNDED' &&
      ['FAILED', 'RECONCILIATION_REQUIRED'].includes(status),
    ),
    guards: displayGuards,
  };
}

export function operationalDisbursementStatus(
  loan: any,
  disbursementStatus: string | null,
) {
  if (loan.status === 'ACTIVE') return 'ACTIVE';
  if (loan.status === 'FUNDING') return 'FUNDING';
  if (disbursementStatus === 'FAILED') return 'DISBURSEMENT_FAILED';
  if (disbursementStatus === 'RECONCILIATION_REQUIRED') {
    return 'RECONCILIATION_REQUIRED';
  }
  if (
    disbursementStatus === 'PROCESSING' ||
    loan.fineractProvisioningStatus === 'PROVISIONING' ||
    loan.fineractDisbursementStatus === 'DISBURSING' ||
    ['DISBURSING', 'AUTOMATIC_DISBURSEMENT'].includes(
      loan.fundedOrchestrationStep,
    )
  ) {
    return 'DISBURSING';
  }
  if (
    loan.status === 'FUNDED' &&
    ['FINAL_AGREEMENT', 'FINALIZING_AGREEMENT'].includes(
      loan.fundedOrchestrationStep,
    )
  ) {
    return 'FINALIZING_AGREEMENT';
  }
  return loan.status === 'FUNDED' ? 'FUNDED' : loan.status;
}
