/** Exact model taxonomy. Free-text loan purpose is deliberately not inferred. */
export const AI_LOAN_INTENTS = [
  'PERSONAL',
  'EDUCATION',
  'MEDICAL',
  'VENTURE',
  'HOMEIMPROVEMENT',
  'DEBTCONSOLIDATION',
] as const;

export type AiLoanIntent = (typeof AI_LOAN_INTENTS)[number];
