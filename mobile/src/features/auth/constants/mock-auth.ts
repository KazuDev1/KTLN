export const MOCK_OTP = '123456';

export const MOCK_AUTH_PHONE_INPUT = '0399614016';
export const MOCK_AUTH_PHONE_E164 = '+84399614016';
export const MOCK_AUTH_PASSWORD = 'Password123!';

export const MOCK_AUTH_USER = {
  id: 'user-demo-001',
  fullName: 'Nguyen Van Real Integration',
  phoneNumber: MOCK_AUTH_PHONE_E164,
  verificationStatus: 'verified' as const,
  role: 'borrower' as const,
  ekycStatus: 'not_started' as const,
};

export const MOCK_REGISTER_FULL_NAME = 'Nguyen Van Demo';
export const MOCK_REGISTER_PHONE_INPUT = '0901234567';
export const MOCK_REGISTER_PHONE_E164 = '+84901234567';
export const MOCK_REGISTER_PASSWORD = 'Password123!';
