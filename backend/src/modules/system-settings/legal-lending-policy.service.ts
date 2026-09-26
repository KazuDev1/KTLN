import { Injectable } from '@nestjs/common';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';

/**
 * Conservative limits for the lending simulation. A deployment must review
 * applicable law and its own lending license before changing this policy.
 * Monetary caps on a total charge are additional product limits, not a
 * statutory substitute for the annual rate limits below.
 */
export const DEFAULT_LEGAL_LENDING_POLICY = {
  version: 'lending-simulation-v1',
  overduePrincipalRateMultiplierMax: 1.5,
  lateInterestOnInterestMaxRate: 0.1,
  maxConfiguredChargePercent: 100,
} as const;

@Injectable()
export class LegalLendingPolicyService {
  getCurrentPolicy() {
    return DEFAULT_LEGAL_LENDING_POLICY;
  }

  assertOverduePrincipalMultiplier(multiplier: number): void {
    if (
      !Number.isFinite(multiplier) ||
      multiplier < 0 ||
      multiplier > DEFAULT_LEGAL_LENDING_POLICY.overduePrincipalRateMultiplierMax
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Mức lãi quá hạn vượt giới hạn cho phép.',
      });
    }
  }

  assertLateInterestAnnualRate(rate: number): void {
    if (
      !Number.isFinite(rate) ||
      rate < 0 ||
      rate > DEFAULT_LEGAL_LENDING_POLICY.lateInterestOnInterestMaxRate
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Mức lãi chậm trả vượt giới hạn cho phép.',
      });
    }
  }

  assertAccrualCap(percent: number | null, amount: number | null): void {
    if (
      percent !== null &&
      (!Number.isFinite(percent) ||
        percent < 0 ||
        percent > DEFAULT_LEGAL_LENDING_POLICY.maxConfiguredChargePercent)
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Giới hạn tiền quá hạn không hợp lệ.',
      });
    }
    if (
      amount !== null &&
      (!Number.isSafeInteger(amount) || amount < 0)
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Giới hạn tiền quá hạn không hợp lệ.',
      });
    }
    if (percent === null && amount === null) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Cần đặt ít nhất một giới hạn tiền quá hạn.',
      });
    }
  }
}
