import { Types } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

const DECIMAL_PATTERN = /^-?\d+(?:\.\d+)?$/;

export function toDecimal128(
  value: number | string,
  scale = 2,
): Types.Decimal128 {
  const normalized = normalizeDecimal(value, scale);
  return Types.Decimal128.fromString(normalized);
}

export function decimalToScaledInteger(
  value: Types.Decimal128 | number | string,
  scale = 2,
): bigint {
  const normalized = normalizeDecimal(
    value instanceof Types.Decimal128 ? value.toString() : value,
    scale,
  );
  const negative = normalized.startsWith('-');
  const absolute = negative ? normalized.slice(1) : normalized;
  const [whole, fraction] = absolute.split('.');
  const result = BigInt(`${whole}${fraction}`);
  return negative ? -result : result;
}

export function scaledIntegerToDecimal(
  value: bigint,
  scale = 2,
): Types.Decimal128 {
  const negative = value < 0n;
  const absolute = (negative ? -value : value)
    .toString()
    .padStart(scale + 1, '0');
  const whole = absolute.slice(0, -scale);
  const fraction = absolute.slice(-scale);
  return Types.Decimal128.fromString(
    `${negative ? '-' : ''}${whole}.${fraction}`,
  );
}

export function decimalToSafeNumber(value: Types.Decimal128): number {
  const result = Number(value.toString());
  if (!Number.isFinite(result)) {
    throw new AppException(ErrorCode.INVALID_DECIMAL_VALUE, {
      message: 'Stored decimal value cannot be represented safely',
    });
  }
  return result;
}

function normalizeDecimal(value: number | string, scale: number): string {
  let raw: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new AppException(ErrorCode.INVALID_DECIMAL_VALUE);
    }
    const rounded = Number(value.toFixed(scale));
    const tolerance = Math.max(1e-9, Number.EPSILON * Math.abs(value) * 100);
    if (Math.abs(value - rounded) <= tolerance) {
      raw = rounded.toString();
    } else {
      raw = value.toString();
    }
  } else {
    raw = value.trim();
  }

  if (!DECIMAL_PATTERN.test(raw)) {
    throw new AppException(ErrorCode.INVALID_DECIMAL_VALUE);
  }
  const negative = raw.startsWith('-');
  const absolute = negative ? raw.slice(1) : raw;
  const [whole, fraction = ''] = absolute.split('.');
  if (fraction.length > scale) {
    throw new AppException(ErrorCode.INVALID_DECIMAL_SCALE, {
      message: `Decimal value supports at most ${scale} fractional digits`,
    });
  }
  return `${negative ? '-' : ''}${whole}.${fraction.padEnd(scale, '0')}`;
}
