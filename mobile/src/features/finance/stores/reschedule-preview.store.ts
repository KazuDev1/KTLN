import { create } from 'zustand';

import type { ApiRescheduleEligibility, ApiReschedulePreview, ReschedulePreviewInput } from '@/features/finance/api/finance.api';

type ReschedulePreviewState = {
  loanId: string | null;
  loanCode: string | null;
  eligibility: ApiRescheduleEligibility | null;
  input: ReschedulePreviewInput | null;
  preview: ApiReschedulePreview | null;
  setPreview: (value: Omit<ReschedulePreviewState, 'setPreview' | 'clear'>) => void;
  clear: () => void;
};

const emptyState = {
  loanId: null,
  loanCode: null,
  eligibility: null,
  input: null,
  preview: null,
};

export const useReschedulePreviewStore = create<ReschedulePreviewState>((set) => ({
  ...emptyState,
  clear: () => set(emptyState),
  setPreview: (value) => set(value),
}));
