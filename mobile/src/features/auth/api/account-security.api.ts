import { authenticatedRequest } from '@/services/api/authenticated-request';

type Envelope<T> = { data?: T; error?: { code?: string; message?: string } | string; message?: string; success?: boolean };

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await authenticatedRequest(path, {
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });
  const payload = (await response.json().catch(() => ({}))) as Envelope<T>;
  if (!response.ok || payload.success === false) {
    const error = typeof payload.error === 'string' ? payload.error : payload.error?.message ?? payload.message;
    throw new Error(error || 'Không thể hoàn tất yêu cầu. Vui lòng thử lại.');
  }
  return (payload.data ?? payload) as T;
}

async function get<T>(path: string): Promise<T> {
  const response = await authenticatedRequest(path);
  const payload = (await response.json().catch(() => ({}))) as Envelope<T>;
  if (!response.ok || payload.success === false) throw new Error('Không thể tải trạng thái bảo mật.');
  return (payload.data ?? payload) as T;
}

export type SecurityStatusResponse = {
  transactionPinConfigured: boolean;
  smartOtpConfigured: boolean;
  smartOtpStatus: 'NOT_CONFIGURED' | 'PENDING' | 'ACTIVE' | 'DISABLED';
};

export type SmartOtpActivationResponse = {
  activationId: string;
  secret: string;
  algorithm: string;
  digits: number;
  period: number;
};

export const accountSecurityApi = {
  changePassword: (input: { confirmPassword: string; currentPassword: string; newPassword: string }) => post<{ success: boolean }>('/api/v1/auth/change-password', input),
  getStatus: () => get<SecurityStatusResponse>('/api/v1/auth/security/status'),
  setTransactionPin: (input: { confirmPin: string; currentPassword: string; pin: string }) => post<{ success: boolean }>('/api/v1/auth/transaction-pin', input),
  enrollBiometric: (input: { deviceId: string; deviceName?: string; platform?: string }) => post<{ biometricCredential: string }>('/api/v1/auth/biometric/enroll', input),
  revokeBiometric: (input: { deviceId: string }) => post<{ success: boolean }>('/api/v1/auth/biometric/revoke', input),
  logoutAll: () => post<{ success: boolean }>('/api/v1/auth/logout-all', {}),

  // Smart OTP
  activateSmartOtp: () => post<SmartOtpActivationResponse>('/api/v1/auth/smart-otp/activate', {}),
  confirmSmartOtpActivation: (activationId: string, otp: string) => post<{ success: boolean }>('/api/v1/auth/smart-otp/activate/confirm', { activationId, otp }),
  verifySmartOtp: (otp: string) => post<{ valid: boolean }>('/api/v1/auth/smart-otp/verify', { otp }),
  disableSmartOtp: () => post<{ success: boolean }>('/api/v1/auth/smart-otp/disable', {}),
};
