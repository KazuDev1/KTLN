import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

export const INVESTMENT_POLICY = {
  currency: 'VND',
  digitsAfterDecimal: 0,
  inMultiplesOf: 100_000,
  minimum: 100_000,
  maximum: 2_000_000_000,
} as const;

export function assertValidInvestmentAmount(amount: number): void {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new AppException(ErrorCode.INVALID_DECIMAL_VALUE, {
      message: 'Investment amount must be a positive VND integer',
    });
  }
  if (amount < INVESTMENT_POLICY.minimum) {
    throw new AppException(ErrorCode.INVESTMENT_LIMIT_EXCEEDED, {
      message: 'Investment amount is below the minimum allowed amount',
    });
  }
  if (amount > INVESTMENT_POLICY.maximum) {
    throw new AppException(ErrorCode.INVESTMENT_LIMIT_EXCEEDED, {
      message: 'Investment amount exceeds the maximum allowed amount',
    });
  }
  if (amount % INVESTMENT_POLICY.inMultiplesOf !== 0) {
    throw new AppException(ErrorCode.INVESTMENT_LIMIT_EXCEEDED, {
      message: 'Investment amount must be a multiple of 100000 VND',
    });
  }
}
