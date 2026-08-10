import { useCallback, useEffect, useState } from 'react';

import { authenticatedRequest } from '@/services/api/authenticated-request';

type ApiEnvelope<T> = { data?: T; error?: { code?: string } | string; success?: boolean };

export const financeConstraints = {
  investmentMinimum: 100_000,
  loanMaximum: 2_000_000_000,
  loanMinimum: 1_000_000,
  loanPurposeMinimumLength: 5,
  repaymentMinimum: 1,
  termMonthsMaximum: 60,
  termMonthsMinimum: 1,
} as const;

export function isApiUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[345][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export type ApiLoanProduct = {
  id: number;
  name: string;
  shortName: string;
  description?: string;
  currency: { code: string; name: string; decimalPlaces: number };
  principal: { default: number; min?: number; max?: number };
  term: { default: number; min?: number; max?: number };
  termFrequencyType: string;
  interest: { default: number; min?: number; max?: number };
  interestFrequencyType: string;
  amortizationType: string;
  interestType: string;
};

export type ApiRepaymentPreviewInstallment = {
  installmentNumber: number;
  dueDate: string;
  principal: number;
  interest: number;
  total: number;
};

export type ApiRepaymentPreview = {
  draftId: string;
  principal: number;
  totalInterest: number;
  totalRepayment: number;
  numberOfRepayments: number;
  installments: ApiRepaymentPreviewInstallment[];
};

export type CreateLoanDraftRequest = {
  loanProductId: number;
  amount: number;
  termMonths: number;
  purpose: string;
  expectedDisbursementDate: string;
  receivingAccountId?: string;
};

export type ApiLoan = {
  amount: string;
  annualInterestRate: string;
  fundedAmount: string;
  id: string;
  purpose: string;
  status: string;
  termMonths: number;
};

export type ApiInvestment = {
  amount: string;
  id: string;
  loan: ApiLoan | null;
  loanId: string;
  status: string;
};

export type ApiPayment = {
  amount: string;
  createdAt: string;
  id: string;
  loanId: string | null;
  status: string;
  type: string;
};

export type ApiNotification = {
  body: string;
  createdAt: string;
  id: string;
  readAt: string | null;
  title: string;
  type: string;
};

export class FinanceApiError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedRequest(path, init);
  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok || payload.success === false) {
    const error = typeof payload.error === 'string' ? payload.error : payload.error?.code;
    throw new FinanceApiError(response.status, error ?? 'REQUEST_FAILED');
  }
  return (payload.data ?? payload) as T;
}

export const financeApi = {
  borrowerLoans: () => request<ApiLoan[]>('/api/v1/borrower/loans'),
  createInvestment: (loanId: string, amount: number, smartOtp: string) => request<ApiInvestment>('/api/v1/investor/investments', {
    body: JSON.stringify({ amount, loanId, smartOtp }),
    method: 'POST',
  }),
  createLoanDraft: (payload: CreateLoanDraftRequest) => request<ApiLoan>('/api/v1/borrower/loans/draft', {
    body: JSON.stringify(payload),
    method: 'POST',
  }),
  loanProducts: () => request<ApiLoanProduct[]>('/api/v1/borrower/loans/products'),
  previewRepayment: (draftId: string) => request<ApiRepaymentPreview>(`/api/v1/borrower/loans/${draftId}/repayment-preview`),
  investments: () => request<ApiInvestment[]>('/api/v1/investor/investments'),
  marketplace: () => request<ApiLoan[]>('/api/v1/investor/loans'),
  notifications: () => request<ApiNotification[]>('/api/v1/notifications'),
  payments: () => request<ApiPayment[]>('/api/v1/payments'),
  requestRepayment: (loanId: string, amount: number, smartOtp: string) => request<ApiPayment>('/api/v1/payments/repayments', {
    body: JSON.stringify({ amount, loanId, smartOtp }),
    method: 'POST',
  }),
};

export function useFinanceResource<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void load()
      .then((value) => { if (active) setData(value); })
      .catch((reason: unknown) => { if (active) setError(reason); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [load]);

  useEffect(() => reload(), [reload]);
  return { data, error, loading, reload };
}

export function apiErrorMessage(error: unknown): string {
  if (error instanceof FinanceApiError) {
    if (error.code === 'SMART_OTP_NOT_ACTIVE') return 'Báº¡n cáº§n kÃ­ch hoáº¡t Smart OTP trÆ°á»›c khi thá»±c hiá»‡n giao dá»‹ch.';
    if (error.code === 'SMART_OTP_INVALID' || error.code === 'SMART_OTP_REPLAYED') return 'Smart OTP khÃ´ng há»£p lá»‡, Ä‘Ã£ háº¿t háº¡n hoáº·c Ä‘Ã£ Ä‘Æ°á»£c sá»­ dá»¥ng.';
    if (error.code === 'SMART_OTP_LOCKED') return 'Smart OTP Ä‘ang táº¡m khÃ³a do nháº­p sai quÃ¡ nhiá»u láº§n.';
    if (error.status === 401) return 'PhiÃªn Ä‘Äƒng nháº­p Ä‘Ã£ háº¿t háº¡n. Vui lÃ²ng Ä‘Äƒng nháº­p láº¡i.';
    if (error.status === 403) return 'TÃ i khoáº£n khÃ´ng cÃ³ quyá»n xem dá»¯ liá»‡u nÃ y.';
    if (error.status === 0) return 'ChÆ°a cáº¥u hÃ¬nh Ä‘á»‹a chá»‰ API cho á»©ng dá»¥ng.';
  }
  return 'KhÃ´ng thá»ƒ káº¿t ná»‘i mÃ¡y chá»§. Vui lÃ²ng thá»­ láº¡i.';
}



