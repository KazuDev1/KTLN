import { useCallback, useEffect, useState } from 'react';

import { authenticatedRequest } from '@/services/api/authenticated-request';

export type ApiLoanEligibility = {
  eligible: boolean;
  reasons: string[];
};

export type ApiBankAccount = {
  id: string;
  bankCode: string;
  bankName: string;
  accountNo?: string;
  accountNoMasked: string;
  currency: string;
  status: string;
  isDefault: boolean;
  availableBalance: number;
  simulated: boolean;
};

export type ApiSupportedBank = {
  code: string;
  name: string;
  simulated: boolean;
  available: boolean;
};

export type ApiContract = {
  id: string;
  contractNumber?: string;
  loanId: string;
  amount: string;
  termMonths: number;
  currency: string;
  status: string;
  signedAt?: string;
  createdAt: string;
};

export type ApiOfficialRepaymentSchedule = {
  principal: number;
  totalInterest: number;
  totalRepayment: number;
  numberOfRepayments: number;
  installments: ApiRepaymentPreviewInstallment[];
};

type ApiEnvelope<T> = { data?: T; error?: { code?: string } | string; message?: string; success?: boolean };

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
  minPrincipal: number;
  maxPrincipal: number;
  borrowerMinPrincipal: number;
  borrowerMaxPrincipal: number;
  effectiveMinPrincipal: number;
  effectiveMaxPrincipal: number;
  eligibleForProduct: boolean;
  term: { default: number; min?: number; max?: number };
  termFrequencyType: string;
  interest: { default: number; min?: number; max?: number };
  interestFrequencyType: string;
  amortizationType: string;
  interestType: string;
  platformFee?: {
    name: string;
    calculationType: string;
    rate: number;
    chargeTime: string;
    currency: string;
  };
};

export type ApiRepaymentPreviewInstallment = {
  installmentNumber: number;
  dueDate: string;
  principal: number;
  interest: number;
  total: number;
};

export type ApiRepaymentPreview = {
  draftId?: string | null;
  principal: number;
  totalPrincipal: number;
  acceptedInterestRatePerPeriod: number;
  annualInterestRate: number;
  termMonths?: number;
  repaymentFrequencyType?: string;
  interestCalculationMethod?: string;
  totalInterest: number;
  platformFee: number;
  totalFees: number;
  totalCost: number;
  totalRepayment: number;
  numberOfRepayments: number;
  installments: ApiRepaymentPreviewInstallment[];
  previewFingerprint: string;
};

export type CreateLoanDraftRequest = {
  loanProductId: number;
  amount: number;
  termMonths: number;
  loanIntent: string;
  purpose: string;
  requestedInterestRate: number;
  previewFingerprint?: string;
};

export type ApiLoan = {
  id: string;
  loanProductId: number;
  loanProductName?: string | null;
  amount: string;
  fundedAmount: string;
  outstandingPrincipal?: string;
  currency?: string | null;
  termMonths: number;
  annualInterestRate: string;
  acceptedInterestRatePerPeriod?: number;
  acceptedPlatformFee?: string;
  productInterestRateFrequencyType?: string | null;
  productAmortizationType?: string | null;
  productInterestType?: string | null;
  productRepaymentEvery?: number | null;
  productRepaymentFrequencyType?: string | null;
  expectedNumberOfRepayments?: number | null;
  expectedDisbursementDate?: string | null;
  actualDisbursementDate?: string | null;
  purpose: string;
  loanIntent?: string | null;
  status: string;
  createdAt: string;
  updatedAt?: string;
  submittedAt?: string | null;
  approvedAt?: string;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  settledAt?: string | null;
  acceptedRepaymentPreview?: {
    totalPrincipal?: number;
    totalInterest?: number;
    platformFee?: number;
    totalFees?: number;
    totalCost?: number;
    totalRepayment?: number;
    installments?: ApiRepaymentPreviewInstallment[];
  } | null;
};

export type ApiLoanDetail = ApiLoan;

export type ApiLoanListPagination = {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};

export type ApiPaginatedLoans = {
  items: ApiLoan[];
  pagination: ApiLoanListPagination;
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
    const error = typeof payload.error === 'string' ? payload.error : payload.error?.code ?? payload.message;
    throw new FinanceApiError(response.status, error ?? 'REQUEST_FAILED');
  }
  return (payload.data ?? payload) as T;
}

export const financeApi = {
  supportedBanks: () => request<ApiSupportedBank[]>('/api/v1/banking/banks'),
  bankAccounts: () => request<{ accounts: ApiBankAccount[] }>('/api/v1/banking/accounts'),
  linkBankAccount: (bankCode: string) => request<ApiBankAccount>('/api/v1/banking/accounts/link', {
    body: JSON.stringify({ bankCode }),
    method: 'POST',
  }),
  checkEligibility: () => request<ApiLoanEligibility>('/api/v1/borrower/loans/eligibility'),
  borrowerLoans: (params: { page?: number; limit?: number; status?: string } = {}) => {
    const search = new URLSearchParams();
    if (params.page !== undefined) search.set('page', String(params.page));
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    if (params.status) search.set('status', params.status);
    const query = search.toString();
    return request<ApiPaginatedLoans>(`/api/v1/borrower/loans${query ? `?${query}` : ''}`);
  },
  borrowerLoanDetail: (loanId: string) => request<ApiLoanDetail>(`/api/v1/borrower/loans/${loanId}`),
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
  previewRepaymentFromInput: (payload: Omit<CreateLoanDraftRequest, 'previewFingerprint'>) => request<ApiRepaymentPreview>('/api/v1/borrower/loans/repayment-preview', {
    body: JSON.stringify(payload),
    method: 'POST',
  }),
  submitLoanDraft: (draftId: string, previewFingerprint: string) => request<ApiLoan>(`/api/v1/borrower/loans/${draftId}/submit`, {
    body: JSON.stringify({ previewFingerprint }),
    method: 'POST',
  }),
  getContract: (loanId: string) => request<ApiContract>(`/api/v1/borrower/loans/${loanId}/contract`),
  createContract: (loanId: string) => request<ApiContract>(`/api/v1/borrower/loans/${loanId}/contract`, {
    method: 'POST',
  }),
  signContract: (loanId: string, smartOtp: string) => request<ApiContract>(`/api/v1/borrower/loans/${loanId}/contract/sign`, {
    body: JSON.stringify({ smartOtp }),
    method: 'POST',
  }),
  officialSchedule: (loanId: string) => request<ApiOfficialRepaymentSchedule>(`/api/v1/borrower/loans/${loanId}/repayment-schedule`),
  investments: () => request<ApiInvestment[]>('/api/v1/investor/investments'),
  marketplace: () => request<ApiLoan[]>('/api/v1/investor/loans'),
  notifications: () => request<ApiNotification[]>('/api/v1/notifications'),
  payments: () => request<ApiPayment[]>('/api/v1/payments'),
  requestRepayment: (loanId: string, amount: number, smartOtp: string, idempotencyKey: string) => request<ApiPayment>('/api/v1/payments/repayments', {
    body: JSON.stringify({ amount, loanId, smartOtp, idempotencyKey }),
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
    if (error.code === 'BANK_NOT_SUPPORTED') return 'Ngân hàng mô phỏng này chưa được hỗ trợ.';
    if (error.code === 'BANK_SAVINGS_PRODUCT_NOT_FOUND') return 'Tài khoản HD Bank mô phỏng chưa sẵn sàng. Vui lòng thử lại sau.';
    if (error.code === 'BANK_ACCOUNT_ACTIVATION_FAILED' || error.code === 'BANK_ACCOUNT_LINK_FAILED') return 'Không thể liên kết tài khoản ngân hàng mô phỏng. Vui lòng thử lại.';
    if (error.code === 'INVALID_LOAN_ID') return 'Loan request is invalid. Please return to the loan list.';
    if (error.code === 'LOAN_PREVIEW_REQUIRED') return 'Vui lòng xem và xác nhận dự toán trước khi nộp yêu cầu vay.';
    if (error.status >= 400) return 'The request could not be completed. Please check the details and try again.';
    if (error.code === 'SMART_OTP_NOT_ACTIVE') return 'Bạn cần kích hoạt Smart OTP trước khi thực hiện giao dịch.';
    if (error.code === 'SMART_OTP_INVALID' || error.code === 'SMART_OTP_REPLAYED') return 'Smart OTP không hợp lệ, đã hết hạn hoặc đã được sử dụng.';
    if (error.code === 'SMART_OTP_LOCKED') return 'Smart OTP đang tạm khóa do nhập sai quá nhiều lần.';
    if (error.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    if (error.status === 403) return 'Tài khoản không có quyền xem dữ liệu này.';
    if (error.status === 0) return 'Chưa cấu hình địa chỉ API cho ứng dụng.';
  }
  return 'Không thể kết nối máy chủ. Vui lòng thử lại.';
}
