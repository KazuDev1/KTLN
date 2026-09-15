import { randomBytes } from 'crypto';

/**
 * Crockford's Base32 lowercase alphabet for canonical TypeID encoding.
 * 32 characters: 0-9 and a-z excluding i, l, o, u to prevent confusion.
 */
export const CROCKFORD_BASE32_LOWER = '0123456789abcdefghjkmnpqrstvwxyz';

/**
 * Human-safe uppercase alphabet for business reference codes.
 * 31 characters: excludes 0, 1, I, L, O to eliminate customer reading errors.
 */
export const HUMAN_SAFE_UPPER = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/**
 * Encodes a 16-byte buffer (48-bit timestamp + 80-bit randomness) into a 26-char Crockford Base32 string.
 */
export function encodeCrockfordBase32(buffer: Buffer): string {
  if (buffer.length !== 16) {
    throw new Error(
      'Buffer must be exactly 16 bytes for Crockford Base32 128-bit encoding',
    );
  }

  // 128 bits = 25 * 5 bits + 3 bits = 26 Base32 characters (130 bits total, 2 bits zero padding at MSB)
  let str = '';

  // Char 0: top 3 bits of byte 0
  str += CROCKFORD_BASE32_LOWER[(buffer[0] >> 5) & 0x07];
  // Char 1: bottom 5 bits of byte 0
  str += CROCKFORD_BASE32_LOWER[buffer[0] & 0x1f];

  // Bytes 1..15 are 15 bytes = 120 bits = 24 characters of 5 bits each
  let bitBuffer = 0;
  let bitCount = 0;

  for (let i = 1; i < 16; i++) {
    bitBuffer = (bitBuffer << 8) | buffer[i];
    bitCount += 8;
    while (bitCount >= 5) {
      bitCount -= 5;
      const index = (bitBuffer >> bitCount) & 0x1f;
      str += CROCKFORD_BASE32_LOWER[index];
    }
  }

  return str;
}

/**
 * Generates a Type-Prefixed Canonical Identifier (TypeID standard).
 * Format: [prefix]_[26-char-crockford-base32-ulid]
 *
 * Properties:
 * - 48-bit timestamp: K-Sortable by creation time (millisecond precision).
 * - 80-bit cryptographic entropy: 2^80 possibilities per millisecond.
 * - Distributed safety: p < 10^-18 collision risk without centralized locks.
 * - Lowercase & URL-safe.
 */
export function generateCanonicalId(
  prefix: string,
  timestamp = Date.now(),
): string {
  if (!prefix || !/^[a-z][a-z0-9]{1,7}$/.test(prefix)) {
    throw new Error(
      `Invalid entity prefix: "${prefix}". Prefix must be 2-8 lowercase alphanumeric chars starting with a letter.`,
    );
  }

  const timeBuf = Buffer.alloc(6);
  timeBuf.writeUIntBE(timestamp, 0, 6);

  const randBuf = randomBytes(10);
  const combined = Buffer.concat([timeBuf, randBuf]); // Exactly 16 bytes

  const ulid = encodeCrockfordBase32(combined);
  return `${prefix}_${ulid}`;
}

/**
 * Generates a Human-Readable Business Reference Code.
 * Format: [PREFIX]-[YYMMDD]-[6-CHAR-HUMAN-SAFE-UPPER]
 * Example: LN-260829-K8X4P9
 *
 * Collision probability:
 * - 31^6 = 887,503,681 combinations per calendar day.
 * - For 1,000 creations/day: p < 0.056%.
 * - With atomic retry loop: p < 10^-12.
 */
export function generateReferenceCode(
  prefix: string,
  date = new Date(),
): string {
  if (!prefix || !/^[A-Z]{2,4}$/.test(prefix)) {
    throw new Error(
      `Invalid reference prefix: "${prefix}". Reference prefix must be 2-4 uppercase letters.`,
    );
  }

  const yy = String(date.getFullYear()).slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');

  const randBuf = randomBytes(6);
  let randomPart = '';
  for (let i = 0; i < 6; i++) {
    randomPart += HUMAN_SAFE_UPPER[randBuf[i] % HUMAN_SAFE_UPPER.length];
  }

  return `${prefix}-${yy}${mm}${dd}-${randomPart}`;
}

/**
 * Checks if a string is a valid Canonical TypeID.
 */
export function isCanonicalId(
  value: unknown,
  expectedPrefix?: string,
): boolean {
  if (typeof value !== 'string') return false;
  if (expectedPrefix) {
    const regex = new RegExp(`^${expectedPrefix}_[0-9a-z]{26}$`);
    return regex.test(value);
  }
  return /^[a-z][a-z0-9]{1,7}_[0-9a-z]{26}$/.test(value);
}

/**
 * Checks if a string is a valid Business Reference Code.
 */
export function isReferenceCode(
  value: unknown,
  expectedPrefix?: string,
): boolean {
  if (typeof value !== 'string') return false;
  if (expectedPrefix) {
    const regex = new RegExp(`^${expectedPrefix}-\\d{6}-[0-9A-Z]{6}$`);
    return regex.test(value);
  }
  return /^[A-Z]{2,4}-\d{6}-[0-9A-Z]{6}$/.test(value);
}

/**
 * Checks if a string is a standard RFC4122 UUID (v4).
 */
export function isLegacyUuid(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

/**
 * Universal polymorphic identifier validator.
 * Accepts either:
 * 1. Canonical TypeID (e.g. "loan_01j7x...")
 * 2. Business Reference Code (e.g. "LN-260829-K8X4P9")
 * 3. Legacy RFC4122 UUID (e.g. "550e8400-e29b-41d4-a716-446655440000")
 */
export function isEntityIdentifier(
  value: unknown,
  canonicalPrefix?: string,
  referencePrefix?: string,
): boolean {
  if (typeof value !== 'string' || value.trim().length === 0) return false;
  const trimmed = value.trim();
  return (
    isCanonicalId(trimmed, canonicalPrefix) ||
    isReferenceCode(trimmed, referencePrefix) ||
    isLegacyUuid(trimmed)
  );
}
