import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AppException } from '@common/exceptions/app.exception';
import {
  assertValidTestRegistrationOtp,
  DEFAULT_REGISTRATION_TEST_OTP,
} from './registration-otp.policy';

describe('customer registration test OTP policy', () => {
  it('accepts the default OTP outside production', () => {
    expect(() =>
      assertValidTestRegistrationOtp({
        environment: 'development',
        providedOtp: DEFAULT_REGISTRATION_TEST_OTP,
      }),
    ).not.toThrow();
  });

  it('rejects an incorrect OTP', () => {
    expect(() =>
      assertValidTestRegistrationOtp({
        environment: 'development',
        providedOtp: '000000',
      }),
    ).toThrow(AppException);
  });

  it('is disabled in production even when the OTP is correct', () => {
    expect(() =>
      assertValidTestRegistrationOtp({
        environment: 'production',
        providedOtp: DEFAULT_REGISTRATION_TEST_OTP,
      }),
    ).toThrow(AppException);
  });
});
