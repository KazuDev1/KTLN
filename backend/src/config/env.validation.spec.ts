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

  it('requires a real HTTP AI service configuration when the HTTP provider is selected', () => {
    const secureEnvironment = {
      ...baseEnvironment(),
      SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    };
    expect(() =>
      validateEnv({
        ...secureEnvironment,
        CREDIT_SCORING_PROVIDER: 'http',
      }),
    ).toThrow('CREDIT_SCORING_API_URL is required');

    expect(() =>
      validateEnv({
        ...secureEnvironment,
        CREDIT_SCORING_API_TIMEOUT_MS: '10',
      }),
    ).toThrow('CREDIT_SCORING_API_TIMEOUT_MS must be an integer');
  });

  it('never permits the development AI provider in production', () => {
    expect(() =>
      validateEnv({
        ...baseEnvironment(),
        NODE_ENV: 'production',
        CREDIT_SCORING_PROVIDER: 'development',
        SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      }),
    ).toThrow('CREDIT_SCORING_PROVIDER must be http in production');
  });

});
