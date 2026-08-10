import { BadRequestException, ForbiddenException } from '@nestjs/common';

// The mobile development flow intentionally uses this fixed test OTP.
export const DEFAULT_REGISTRATION_TEST_OTP = '123456';

export function assertValidTestRegistrationOtp(input: {
  environment?: string;
  expectedOtp?: string;
  providedOtp: string;
}): void {
  if (input.environment === 'production') {
    throw new ForbiddenException({
      error: 'TEST_OTP_DISABLED',
      message: 'Test registration OTP is disabled in production',
    });
  }

  if (
    input.providedOtp !== (input.expectedOtp ?? DEFAULT_REGISTRATION_TEST_OTP)
  ) {
    throw new BadRequestException({
      error: 'INVALID_OTP',
      message: 'Mã OTP không hợp lệ',
    });
  }
}
