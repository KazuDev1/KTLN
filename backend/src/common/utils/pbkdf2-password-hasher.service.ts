import { Injectable } from '@nestjs/common';
import { pbkdf2, randomBytes, timingSafeEqual } from 'crypto';
import { promisify } from 'util';
import { PasswordHasher } from './password-hasher.interface';

const pbkdf2Async = promisify(pbkdf2);
const ITERATIONS = 120_000;
const KEY_LENGTH = 32;
const DIGEST = 'sha256';

@Injectable()
export class Pbkdf2PasswordHasher implements PasswordHasher {
  async compare(plainText: string, passwordHash: string): Promise<boolean> {
    const [algorithm, iterations, salt, storedHash] = passwordHash.split(':');

    if (algorithm !== 'pbkdf2' || !iterations || !salt || !storedHash) {
      return false;
    }

    const candidate = await pbkdf2Async(
      plainText,
      salt,
      Number(iterations),
      KEY_LENGTH,
      DIGEST,
    );
    const stored = Buffer.from(storedHash, 'hex');

    return (
      stored.length === candidate.length && timingSafeEqual(stored, candidate)
    );
  }

  async hash(plainText: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const hash = await pbkdf2Async(
      plainText,
      salt,
      ITERATIONS,
      KEY_LENGTH,
      DIGEST,
    );

    return `pbkdf2:${ITERATIONS}:${salt}:${hash.toString('hex')}`;
  }
}
