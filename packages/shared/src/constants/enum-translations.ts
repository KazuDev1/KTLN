export const ENUM_TRANSLATION_KEYS: Record<string, string> = {
  LOW: 'values.low',
  MEDIUM: 'values.medium',
  HIGH: 'values.high',
  CRITICAL: 'values.critical',
  POOR: 'values.poor',
  BELOW_AVERAGE: 'values.belowAverage',
  FAIR: 'values.fair',
  AVERAGE: 'values.average',
  GOOD: 'values.good',
  VERY_GOOD: 'values.veryGood',
  EXCELLENT: 'values.excellent',
  APPROVED: 'values.approved',
  PENDING: 'values.pending',
  SUBMITTED: 'values.submitted',
  UNDER_REVIEW: 'values.underReview',
  NOT_STARTED: 'values.notStarted',
  REJECTED: 'values.rejected',
  CONFIRMED: 'values.confirmed',
  FAILED: 'values.failed',
  SKIPPED: 'values.skipped',
  NOT_RECORDED: 'values.notRecorded',
  RUNNING: 'values.inProgress',
  RETRY_REQUIRED: 'values.retryRequired',
};

export function humanizeEnum(value: string): string {
  return value
    .replace(/[._]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

export function getEnumLabel(
  value: string | null | undefined,
  translate: (key: string) => string,
): string {
  if (!value) return '—';
  const key = ENUM_TRANSLATION_KEYS[value];
  if (key) {
    const translated = translate(key);
    if (translated !== key) return translated;
  }
  return humanizeEnum(value);
}

export const AI_INPUT_SOURCE_LABELS: Record<string, string> = {
  EKYC_VERIFIED_DOB: 'detail.aiInputSources.EKYC_VERIFIED_DOB',
  BORROWER_PROFILE: 'detail.aiInputSources.BORROWER_PROFILE',
  LOAN_APPLICATION: 'detail.aiInputSources.LOAN_APPLICATION',
  LOAN_FINAL_TERMS: 'detail.aiInputSources.LOAN_FINAL_TERMS',
  DERIVED: 'detail.aiInputSources.DERIVED',
  SYSTEM_ASSUMPTION: 'detail.aiInputSources.SYSTEM_ASSUMPTION',
  RUNTIME_DERIVED: 'detail.aiInputSources.RUNTIME_DERIVED',
};

export function getAiInputSourceLabel(source: string, translate: (key: string) => string): string {
  const key = AI_INPUT_SOURCE_LABELS[source];
  if (key) {
    const translated = translate(key);
    if (translated !== key) return translated;
  }
  return source;
}