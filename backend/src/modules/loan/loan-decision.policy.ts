export const LOAN_DECISION_MODES = ['AUTO', 'ASSISTED', 'MANUAL'] as const;
export type LoanDecisionMode = (typeof LOAN_DECISION_MODES)[number];

export const LOAN_DECISION_OUTCOMES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
] as const;
export type LoanDecisionOutcome = (typeof LOAN_DECISION_OUTCOMES)[number];

export const LOAN_DECISION_SOURCES = ['SYSTEM_POLICY', 'STAFF'] as const;
export type LoanDecisionSource = (typeof LOAN_DECISION_SOURCES)[number];

export const LOAN_AUTO_APPROVAL_BATCH_LIMIT = 50;

export interface LoanDecisionPolicy {
  autoApprovalEnabled: boolean;
  autoApprovalThreshold: number;
  assistedReviewThreshold: number | null;
  maxAutoApprovalAmount: number | null;
  policyVersion: string;
}

export interface LoanDecisionEvaluationInput {
  probabilityOfDefault: unknown;
  loanAmount: number;
  hardBlockers?: readonly string[];
}

export interface LoanDecisionEvaluation {
  mode: LoanDecisionMode;
  outcome: LoanDecisionOutcome;
  source: 'SYSTEM_POLICY';
  reasons: string[];
  requiresHumanDecision: boolean;
}

const normalizedNumber = (value: unknown): number | null => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Evaluate only the operational decision policy. AI's technical predicted
 * class is intentionally not an input; probability of default is the only
 * model output used by this policy.
 */
export function evaluateLoanDecision(
  input: LoanDecisionEvaluationInput,
  policy: LoanDecisionPolicy,
): LoanDecisionEvaluation {
  const blockers = [...(input.hardBlockers ?? [])].filter(Boolean);
  const probabilityOfDefault = normalizedNumber(input.probabilityOfDefault);

  if (
    probabilityOfDefault === null ||
    probabilityOfDefault < 0 ||
    probabilityOfDefault > 1
  ) {
    return {
      mode: 'MANUAL',
      outcome: 'PENDING',
      source: 'SYSTEM_POLICY',
      reasons: [...blockers, 'AI_RISK_UNAVAILABLE'],
      requiresHumanDecision: true,
    };
  }

  if (blockers.length > 0) {
    return {
      mode: 'MANUAL',
      outcome: 'PENDING',
      source: 'SYSTEM_POLICY',
      reasons: blockers,
      requiresHumanDecision: true,
    };
  }

  const canUseAssistedReview =
    policy.assistedReviewThreshold !== null &&
    probabilityOfDefault < policy.assistedReviewThreshold;
  const amountExceedsAutoLimit =
    policy.maxAutoApprovalAmount !== null &&
    input.loanAmount > policy.maxAutoApprovalAmount;

  if (!policy.autoApprovalEnabled) {
    return {
      mode: canUseAssistedReview ? 'ASSISTED' : 'MANUAL',
      outcome: 'PENDING',
      source: 'SYSTEM_POLICY',
      reasons: ['AUTO_APPROVAL_DISABLED'],
      requiresHumanDecision: true,
    };
  }

  if (amountExceedsAutoLimit) {
    return {
      mode: canUseAssistedReview ? 'ASSISTED' : 'MANUAL',
      outcome: 'PENDING',
      source: 'SYSTEM_POLICY',
      reasons: ['AUTO_APPROVAL_AMOUNT_LIMIT_EXCEEDED'],
      requiresHumanDecision: true,
    };
  }

  if (probabilityOfDefault < policy.autoApprovalThreshold) {
    return {
      mode: 'AUTO',
      outcome: 'APPROVED',
      source: 'SYSTEM_POLICY',
      reasons: ['PD_BELOW_AUTO_APPROVAL_THRESHOLD'],
      requiresHumanDecision: false,
    };
  }

  return {
    mode: canUseAssistedReview ? 'ASSISTED' : 'MANUAL',
    outcome: 'PENDING',
    source: 'SYSTEM_POLICY',
    reasons: ['PD_ABOVE_OR_EQUAL_AUTO_APPROVAL_THRESHOLD'],
    requiresHumanDecision: true,
  };
}
