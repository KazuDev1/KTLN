import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { assertValidTestRegistrationOtp } from './registration-otp.policy';

describe('customer registration test OTP policy', () => {
  it('accepts only the configured test code when explicitly enabled, including NODE_ENV=production', () => {
    expect(() =>
      assertValidTestRegistrationOtp({
        enabled: true,
        expectedOtp: '123456',
        providedOtp: '123456',
      }),
    ).not.toThrow();
  });

  it('rejects a different code even when the test code is enabled', () => {
    expect(() =>
      assertValidTestRegistrationOtp({
        enabled: true,
        expectedOtp: '123456',
        providedOtp: '111111',
      }),
    ).toThrow(new AppException(ErrorCode.INVALID_OTP));
  });

  it('does not bypass OTP when the explicit feature flag is disabled', () => {
    expect(() =>
      assertValidTestRegistrationOtp({
        enabled: false,
        expectedOtp: '123456',
        providedOtp: '123456',
      }),
    ).toThrow(new AppException(ErrorCode.TEST_OTP_DISABLED));
  });

  it('rejects an enabled flag without a configured six-digit code', () => {
    expect(() =>
      assertValidTestRegistrationOtp({
        enabled: true,
        expectedOtp: '',
        providedOtp: '123456',
      }),
    ).toThrow(new AppException(ErrorCode.INVALID_OTP));
  });
});
