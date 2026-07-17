export const MOCK_OTP = '123456';
export const MOCK_AUTH_PHONE_INPUT = '0399614016';
export const MOCK_AUTH_PHONE_E164 = '+84399614016';
export const MOCK_AUTH_PASSWORD = '123456';

export const MOCK_AUTH_USER = {
  id: 'user-demo-001',
  fullName: 'Nguyễn Quang Huy',
  phoneNumber: MOCK_AUTH_PHONE_E164,
  verificationStatus: 'verified' as const,
  role: 'both' as const,
  ekycStatus: 'not_started' as const,
};
