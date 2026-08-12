import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

// The mobile development flow intentionally uses this fixed test OTP.
export const DEFAULT_REGISTRATION_TEST_OTP = '123456';

export function assertValidTestRegistrationOtp(input: {
  environment?: string;
  expectedOtp?: string;
  providedOtp: string;
}): void {
  if (input.environment === 'production') {
    throw new AppException(ErrorCode.TEST_OTP_DISABLED);
  }

  if (
    input.providedOtp !== (input.expectedOtp ?? DEFAULT_REGISTRATION_TEST_OTP)
  ) {
    throw new AppException(ErrorCode.INVALID_OTP);
  }
}
