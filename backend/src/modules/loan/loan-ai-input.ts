/**
 * Safe, user-facing diagnostics for the features required by the credit
 * scoring model.  These records deliberately contain no raw borrower values,
 * secrets, provider payloads, or stack traces.
 */
export type AiInputIssue = 'missing' | 'invalid';

export type AiInputSource =
  | 'USER_PROFILE'
  | 'BORROWER_PROFILE'
  | 'LOAN_APPLICATION'
  | 'DERIVED';

export interface AiInputDiagnostic {
  field: string;
  source: AiInputSource;
  issue: AiInputIssue;
  label: string;
}

export const AI_INPUT_LABELS: Record<string, string> = {
  person_age: 'Date of birth / age',
  person_income: 'Monthly income',
  person_home_ownership: 'Home ownership',
  person_emp_length: 'Employment length',
  loan_intent: 'Loan intent',
  loan_amnt: 'Loan amount',
  loan_int_rate: 'Annual interest rate',
  cb_person_default_on_file: 'Prior default history',
  cb_person_cred_hist_length: 'Credit history length',
  loan_percent_income: 'Loan-to-income ratio',
};

const AI_INPUT_SOURCES = new Set<AiInputSource>([
  'USER_PROFILE',
  'BORROWER_PROFILE',
  'LOAN_APPLICATION',
  'DERIVED',
]);

export function sanitizeAiInputDiagnostics(value: unknown): AiInputDiagnostic[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const candidate = item as Record<string, unknown>;
    const field = candidate.field;
    const source = candidate.source;
    const issue = candidate.issue;
    if (
      typeof field !== 'string' ||
      !Object.prototype.hasOwnProperty.call(AI_INPUT_LABELS, field) ||
      typeof source !== 'string' ||
      !AI_INPUT_SOURCES.has(source as AiInputSource) ||
      (issue !== 'missing' && issue !== 'invalid')
    ) {
      return [];
    }
    return [{
      field,
      source: source as AiInputSource,
      issue,
      label: AI_INPUT_LABELS[field],
    }];
  });
}

export function aiInputDiagnostic(
  field: string,
  source: AiInputSource,
  issue: AiInputIssue,
): AiInputDiagnostic {
  return { field, source, issue, label: AI_INPUT_LABELS[field] ?? field };
}
