import { Types } from 'mongoose';
import { decimalToScaledInteger } from '@common/utils/decimal.util';

type OwnershipPosition = {
  amount: Types.Decimal128 | number | string;
  principalReturned?: Types.Decimal128 | number | string | null;
  refundedAmount?: Types.Decimal128 | number | string | null;
  transferredPrincipal?: Types.Decimal128 | number | string | null;
};

/** Canonical outstanding principal owned by a position, represented in cents. */
export function outstandingOwnershipCents(position: OwnershipPosition): bigint {
  return (
    decimalToScaledInteger(position.amount, 2) -
    decimalToScaledInteger(position.principalReturned ?? '0', 2) -
    decimalToScaledInteger(position.refundedAmount ?? '0', 2) -
    decimalToScaledInteger(position.transferredPrincipal ?? '0', 2)
  );
}

/** Whole VND for repayment allocation, or null for negative/fractional ownership. */
export function outstandingOwnershipVnd(
  position: OwnershipPosition,
): bigint | null {
  const cents = outstandingOwnershipCents(position);
  if (cents < 0n || cents % 100n !== 0n) return null;
  return cents / 100n;
}

export function decimalFromCents(cents: bigint): Types.Decimal128 {
  const negative = cents < 0n;
  const digits = (negative ? -cents : cents).toString().padStart(3, '0');
  return Types.Decimal128.fromString(
    `${negative ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`,
  );
}

export function centsToMoney(cents: bigint): number {
  return Number(cents) / 100;
}
