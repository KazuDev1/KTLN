import { authenticatedRequest } from '@/services/api/authenticated-request';

type ApiEnvelope<T> = {
  data?: T;
  error?: { message?: string } | string;
  message?: string;
  success?: boolean;
};

export type HomeOwnership = 'OWN' | 'MORTGAGE' | 'RENT' | 'OTHER';

export type BorrowerRiskProfile = {
  creditHistoryLengthYears: number | null;
  employmentLengthYears: number | null;
  hasPriorDefault: boolean | null;
  homeOwnership: HomeOwnership | null;
  monthlyIncome: number | string | null;
  user?: {
    dateOfBirth?: string | null;
    ekycStatus?: string | null;
    fullName?: string | null;
  } | null;
};

export type UpdateBorrowerRiskProfileInput = {
  creditHistoryLengthYears: number;
  employmentLengthYears: number;
  hasPriorDefault: boolean;
  homeOwnership: HomeOwnership;
  monthlyIncome: number;
};

function errorMessage(payload: ApiEnvelope<unknown>) {
  return typeof payload.error === 'string'
    ? payload.error
    : payload.error?.message ?? payload.message ?? 'Unable to save your profile.';
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedRequest(path, init);
  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok || payload.success === false) throw new Error(errorMessage(payload));
  return (payload.data ?? payload) as T;
}

export const borrowerProfileApi = {
  get: () => request<BorrowerRiskProfile>('/api/v1/borrower/profile'),
  updateRiskProfile: (input: UpdateBorrowerRiskProfileInput) =>
    request<BorrowerRiskProfile>('/api/v1/borrower/profile', {
      body: JSON.stringify(input),
      headers: { 'Content-Type': 'application/json' },
      method: 'PATCH',
    }),
};
