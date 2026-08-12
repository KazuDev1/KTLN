import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

/**
 * Encrypt plaintext using AES-256-GCM.
 * Returns a combined string: base64(iv):base64(ciphertext):base64(authTag)
 */
export function encryptAes256Gcm(plaintext: string, keyBase64: string): string {
  const key = decodeAesKey(keyBase64);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: TAG_LENGTH,
  });
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${encrypted.toString('base64')}:${tag.toString('base64')}`;
}

/**
 * Decrypt AES-256-GCM ciphertext produced by encryptAes256Gcm.
 */
export function decryptAes256Gcm(
  ciphertext: string,
  keyBase64: string,
): string {
  const key = decodeAesKey(keyBase64);
  const [ivB64, encryptedB64, tagB64] = ciphertext.split(':');
  if (!ivB64 || !encryptedB64 || !tagB64) {
    throw new Error('Invalid ciphertext format');
  }
  const iv = Buffer.from(ivB64, 'base64');
  const encrypted = Buffer.from(encryptedB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  if (
    iv.length !== IV_LENGTH ||
    encrypted.length === 0 ||
    tag.length !== TAG_LENGTH
  ) {
    throw new Error('Invalid AES-256-GCM ciphertext');
  }
  const decipher = createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: TAG_LENGTH,
  });
  decipher.setAuthTag(tag);
  return decipher.update(encrypted) + decipher.final('utf8');
}

function decodeAesKey(keyBase64: string): Buffer {
  if (
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      keyBase64,
    )
  ) {
    throw new Error('AES-256-GCM key must be canonical base64');
  }
  const key = Buffer.from(keyBase64, 'base64');
  if (key.length !== 32) {
    throw new Error('AES-256-GCM key must be exactly 32 bytes (256 bits)');
  }
  return key;
}
