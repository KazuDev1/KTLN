import { createHmac, randomBytes } from 'crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Encode a Buffer to Base32 (RFC 4648). */
export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

/** Decode a Base32 (RFC 4648) string to Buffer. */
export function base32Decode(encoded: string): Buffer {
  const cleaned = encoded.replace(/=+$/, '').toUpperCase();
  const output: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) throw new Error(`Invalid base32 character: ${char}`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

/** Generate a cryptographically secure TOTP secret (20 bytes = 160 bits, Base32 encoded). */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export interface TotpOptions {
  algorithm?: 'SHA1' | 'SHA256' | 'SHA512';
  digits?: number;
  period?: number;
}

const DEFAULTS: Required<TotpOptions> = {
  algorithm: 'SHA1',
  digits: 6,
  period: 30,
};

function hmacAlgorithm(algo: string): string {
  switch (algo) {
    case 'SHA256':
      return 'sha256';
    case 'SHA512':
      return 'sha512';
    default:
      return 'sha1';
  }
}

/** Generate TOTP code for a given time step. */
function hotpCode(
  secretBase32: string,
  counter: number,
  options: Required<TotpOptions>,
): string {
  const key = base32Decode(secretBase32);
  const counterBuffer = Buffer.alloc(8);
  for (let i = 7; i >= 0; i--) {
    counterBuffer[i] = counter & 0xff;
    counter = Math.floor(counter / 256);
  }
  const hmac = createHmac(hmacAlgorithm(options.algorithm), key);
  hmac.update(counterBuffer);
  const digest = hmac.digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const code =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(code % 10 ** options.digits).padStart(options.digits, '0');
}

/** Get current time step. */
export function currentTimeStep(period: number): number {
  return timeStepAt(Date.now(), period);
}

/** Get a TOTP time step for a supplied Unix timestamp in milliseconds. */
export function timeStepAt(timestampMs: number, period: number): number {
  return Math.floor(timestampMs / 1000 / period);
}

/** Generate TOTP for the current time. */
export function generateTotp(secretBase32: string, opts?: TotpOptions): string {
  const options = { ...DEFAULTS, ...opts };
  const step = timeStepAt(Date.now(), options.period);
  return hotpCode(secretBase32, step, options);
}

/** Generate TOTP at a supplied Unix timestamp in milliseconds, useful for interoperability tests. */
export function generateTotpAt(
  secretBase32: string,
  timestampMs: number,
  opts?: TotpOptions,
): string {
  const options = { ...DEFAULTS, ...opts };
  return hotpCode(
    secretBase32,
    timeStepAt(timestampMs, options.period),
    options,
  );
}

/**
 * Verify a TOTP code with a configurable window.
 * Returns the matched time step if valid, or null if invalid.
 */
export function verifyTotp(
  token: string,
  secretBase32: string,
  opts?: TotpOptions & { window?: number },
): number | null {
  const options = { ...DEFAULTS, ...opts };
  const window = opts?.window ?? 1;
  const step = currentTimeStep(options.period);

  for (let delta = -window; delta <= window; delta++) {
    const candidate = hotpCode(secretBase32, step + delta, options);
    if (timingSafeEqual(token, candidate)) {
      return step + delta;
    }
  }
  return null;
}

/** Constant-time string comparison to prevent timing attacks. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}
