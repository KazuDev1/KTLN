import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

// Kept only as an empty compatibility export for legacy test imports. Runtime
// never falls back to a source-controlled OTP.
export const DEFAULT_REGISTRATION_TEST_OTP = '';

export function assertValidTestRegistrationOtp(input: {
  enabled?: boolean;
  environment?: string;
  expectedOtp?: string;
  providedOtp: string;
}): void {
  if (
    input.enabled !== true ||
    input.environment === 'production' ||
    input.environment === 'staging'
  ) {
    throw new AppException(ErrorCode.TEST_OTP_DISABLED);
  }

  if (!input.expectedOtp || input.providedOtp !== input.expectedOtp) {
    throw new AppException(ErrorCode.INVALID_OTP);
  }
}
