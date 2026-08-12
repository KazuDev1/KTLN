import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

const VIETNAM_MOBILE_NUMBER = /^(?:0|84|\+84)(3|5|7|8|9)\d{8}$/;

export function normalizeVietnamesePhoneNumber(input: string): string {
  const compact = input.replace(/[\s().-]/g, '');

  if (!VIETNAM_MOBILE_NUMBER.test(compact)) {
    throw new AppException(ErrorCode.INVALID_PHONE_NUMBER);
  }

  if (compact.startsWith('+84')) {
    return compact;
  }

  return compact.startsWith('0') ? `+84${compact.slice(1)}` : `+${compact}`;
}
