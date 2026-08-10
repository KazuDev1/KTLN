import { randomBytes } from 'crypto';
import {
  base32Decode,
  generateTotpAt,
  generateTotpSecret,
  verifyTotp,
} from './totp';

describe('TOTP RFC 6238 compatibility', () => {
  const sha1Secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

  it.each([
    [59, '94287082'],
    [1_111_111_109, '07081804'],
    [1_111_111_111, '14050471'],
    [1_234_567_890, '89005924'],
    [2_000_000_000, '69279037'],
    [20_000_000_000, '65353130'],
  ])('matches RFC 6238 SHA-1 vector at %d seconds', (seconds, expected) => {
    expect(generateTotpAt(sha1Secret, seconds * 1000, { digits: 8 })).toBe(
      expected,
    );
  });

  it('generates a 160-bit Base32 secret from CSPRNG bytes', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]+$/);
    expect(base32Decode(secret)).toHaveLength(20);
    expect(secret).not.toBe(generateTotpSecret());
  });

  it('accepts only the configured adjacent time window', () => {
    const now = 1_700_000_000_000;
    const token = generateTotpAt(sha1Secret, now, { digits: 6 });
    jest.spyOn(Date, 'now').mockReturnValue(now + 30_000);

    expect(verifyTotp(token, sha1Secret, { window: 1 })).not.toBeNull();
    expect(verifyTotp(token, sha1Secret, { window: 0 })).toBeNull();

    jest.restoreAllMocks();
  });
});
