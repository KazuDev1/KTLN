import { randomBytes } from 'crypto';
import { decryptAes256Gcm, encryptAes256Gcm } from './aes-256-gcm';

describe('AES-256-GCM utility', () => {
  const key = randomBytes(32).toString('base64');

  it('round-trips authenticated ciphertext with a fresh nonce', () => {
    const first = encryptAes256Gcm('sensitive-totp-secret', key);
    const second = encryptAes256Gcm('sensitive-totp-secret', key);

    expect(first).not.toBe(second);
    expect(first).not.toContain('sensitive-totp-secret');
    expect(decryptAes256Gcm(first, key)).toBe('sensitive-totp-secret');
  });

  it('rejects tampered ciphertext and malformed keys', () => {
    const ciphertext = encryptAes256Gcm('secret', key);
    const [iv, encrypted, tag] = ciphertext.split(':');
    expect(() =>
      decryptAes256Gcm(`${iv}:${encrypted}:${tag.slice(0, -2)}AA`, key),
    ).toThrow();
    expect(() => encryptAes256Gcm('secret', 'not-base64')).toThrow();
  });
});
