import { randomBytes } from 'crypto';
import { validateEnv } from './env.validation';

function baseEnvironment() {
  return {
    EKYC_BASE_URL: 'http://localhost:8000/api',
    EKYC_INTERNAL_API_KEY: 'test-key',
    MINIO_ACCESS_KEY: 'minio-access',
    MINIO_EKYC_BUCKET: 'ekyc-private',
    MINIO_ENDPOINT: 'http://localhost:9000',
    MINIO_SECRET_KEY: 'minio-secret',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/p2p_lending',
    NODE_ENV: 'test',
  };
}

describe('environment validation', () => {
  it('requires a real AES-256 key for Smart OTP', () => {
    expect(() => validateEnv(baseEnvironment())).toThrow(
      'SMART_OTP_ENCRYPTION_KEY is required',
    );
    expect(() =>
      validateEnv({
        ...baseEnvironment(),
        SMART_OTP_ENCRYPTION_KEY: 'not-a-valid-aes-key',
      }),
    ).toThrow(
      'SMART_OTP_ENCRYPTION_KEY must be a canonical base64-encoded 32-byte key',
    );
  });

  it('accepts an exact 32-byte base64 Smart OTP key', () => {
    const environment = validateEnv({
      ...baseEnvironment(),
      SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    });

    expect(
      Buffer.from(environment.SMART_OTP_ENCRYPTION_KEY!, 'base64'),
    ).toHaveLength(32);
  });

  it('rejects enabling the development admin in production', () => {
    expect(() =>
      validateEnv({
        ...baseEnvironment(),
        ENABLE_DEV_ADMIN_LOGIN: 'true',
        FINERACT_PROVIDER: 'fineract',
        FIREBASE_CLIENT_EMAIL: 'firebase@example.com',
        FIREBASE_PRIVATE_KEY: 'private-key',
        FIREBASE_PROJECT_ID: 'firebase-project',
        IDENTITY_PROVIDER: 'keycloak',
        JWT_SECRET: 'production-secret',
        NODE_ENV: 'production',
        SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      }),
    ).toThrow('ENABLE_DEV_ADMIN_LOGIN must be false in production');
  });
});
