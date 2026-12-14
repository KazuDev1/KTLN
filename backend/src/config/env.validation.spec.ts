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
  it.each(['test', 'staging', 'production', undefined])(
    'rejects the standalone development override for NODE_ENV=%s',
    (NODE_ENV) => {
      expect(() =>
        validateEnv({
          ...baseEnvironment(),
          NODE_ENV,
          ALLOW_STANDALONE_MONGO_DEV: 'true',
        }),
      ).toThrow(
        'ALLOW_STANDALONE_MONGO_DEV requires explicit NODE_ENV=development',
      );
    },
  );

  it('accepts an explicit standalone override in development', () => {
    expect(
      validateEnv({
        ...baseEnvironment(),
        NODE_ENV: 'development',
        ALLOW_STANDALONE_MONGO_DEV: 'true',
        SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      }).ALLOW_STANDALONE_MONGO_DEV,
    ).toBe('true');
  });

  it('defaults SmartCA to the mock provider', () => {
    const result = validateEnv({
      ...baseEnvironment(),
      SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    });
    expect(result.SMART_CA_PROVIDER).toBe('mock');
  });

  it('allows the documented token placeholder while Blockchain integration is disabled', () => {
    const result = validateEnv({
      ...baseEnvironment(),
      BLOCKCHAIN_ENABLED: 'false',
      BLOCKCHAIN_GATEWAY_AUTH_TOKEN: 'REPLACE_ME',
      SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    });
    expect(result.BLOCKCHAIN_GATEWAY_AUTH_TOKEN).toBe('REPLACE_ME');
  });

  it('rejects an unsupported SmartCA provider', () => {
    expect(() =>
      validateEnv({
        ...baseEnvironment(),
        SMART_CA_PROVIDER: 'unsupported',
        SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      }),
    ).toThrow('SMART_CA_PROVIDER must be either "mock" or "vnpt"');
  });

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

  it('accepts the separately gated registration test OTP configuration', () => {
    const environment = validateEnv({
      ...baseEnvironment(),
      ENABLE_TEST_REGISTRATION_OTP: 'true',
      TEST_REGISTRATION_OTP: '123456',
      SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    });

    expect(environment.ENABLE_TEST_REGISTRATION_OTP).toBe('true');
    expect(environment.TEST_REGISTRATION_OTP).toBe('123456');
  });

  it('defaults Fineract authentication to Basic and validates explicit modes', () => {
    const basic = validateEnv({
      ...baseEnvironment(),
      SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    });
    expect(basic.FINERACT_AUTH_MODE).toBe('basic');

    const oauth = validateEnv({
      ...baseEnvironment(),
      FINERACT_AUTH_MODE: 'oauth',
      SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    });
    expect(oauth.FINERACT_AUTH_MODE).toBe('oauth');

    expect(() =>
      validateEnv({
        ...baseEnvironment(),
        FINERACT_AUTH_MODE: 'bearer',
        SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      }),
    ).toThrow('FINERACT_AUTH_MODE must be either "basic" or "oauth"');
  });

  it('requires an explicit overdue penalty charge when the Fineract provider is enabled', () => {
    const fineractEnvironment = {
      ...baseEnvironment(),
      FINERACT_PROVIDER: 'fineract',
      FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID: '100',
      FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID: '101',
      FINERACT_PLATFORM_FEE_CHARGE_ID: '1',
      FINERACT_LOAN_RESCHEDULE_REASON_ID: '100',
      SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    };

    expect(() => validateEnv(fineractEnvironment)).toThrow(
      'FINERACT_OVERDUE_CHARGE_ID is required when FINERACT_PROVIDER=fineract',
    );

    expect(
      validateEnv({
        ...fineractEnvironment,
        FINERACT_OVERDUE_CHARGE_ID: '2',
      }).FINERACT_OVERDUE_CHARGE_ID,
    ).toBe('2');
  });

  it('requires a sufficiently long Gateway token when Blockchain integration is enabled', () => {
    const enabledEnvironment = {
      ...baseEnvironment(),
      BLOCKCHAIN_ENABLED: 'true',
      BLOCKCHAIN_GATEWAY_URL: 'http://localhost:8088',
      SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    };

    expect(() => validateEnv(enabledEnvironment)).toThrow(
      'BLOCKCHAIN_GATEWAY_AUTH_TOKEN is required when BLOCKCHAIN_ENABLED=true',
    );
    expect(() =>
      validateEnv({
        ...enabledEnvironment,
        BLOCKCHAIN_GATEWAY_AUTH_TOKEN: 'too-short',
      }),
    ).toThrow('BLOCKCHAIN_GATEWAY_AUTH_TOKEN must be at least 32 characters');

    const configured = validateEnv({
      ...enabledEnvironment,
      BLOCKCHAIN_GATEWAY_AUTH_TOKEN:
        'test-backend-gateway-token-0123456789abcdef',
    });
    expect(configured.BLOCKCHAIN_GATEWAY_AUTH_TOKEN).toBe(
      'test-backend-gateway-token-0123456789abcdef',
    );
  });

  it('requires HTTPS for a non-loopback Gateway in staging and production', () => {
    const loopbackEnvironment = {
      ...baseEnvironment(),
      NODE_ENV: 'staging',
      EKYC_BASE_URL: 'https://ekyc.example.test/api',
      BLOCKCHAIN_ENABLED: 'true',
      BLOCKCHAIN_GATEWAY_URL: 'http://localhost:8088',
      BLOCKCHAIN_GATEWAY_AUTH_TOKEN:
        'test-backend-gateway-token-0123456789abcdef',
      CORS_ORIGIN: 'https://admin.example.test',
      PASSWORD_RESET_OTP_DELIVERY_URL: 'https://otp.example.test/send',
      PASSWORD_RESET_OTP_DELIVERY_API_KEY: 'test-api-key',
      SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    };
    expect(validateEnv(loopbackEnvironment).BLOCKCHAIN_GATEWAY_URL).toBe(
      'http://localhost:8088',
    );

    expect(() =>
      validateEnv({
        ...baseEnvironment(),
        NODE_ENV: 'staging',
        EKYC_BASE_URL: 'https://ekyc.example.test/api',
        BLOCKCHAIN_ENABLED: 'true',
        BLOCKCHAIN_GATEWAY_URL: 'http://gateway.internal:8088',
        BLOCKCHAIN_GATEWAY_AUTH_TOKEN:
          'test-backend-gateway-token-0123456789abcdef',
        CORS_ORIGIN: 'https://admin.example.test',
        PASSWORD_RESET_OTP_DELIVERY_URL: 'https://otp.example.test/send',
        PASSWORD_RESET_OTP_DELIVERY_API_KEY: 'test-api-key',
        SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      }),
    ).toThrow(
      'BLOCKCHAIN_GATEWAY_URL must use HTTPS outside loopback in staging and production',
    );
  });

  it('rejects a test registration OTP configured while its feature flag is off', () => {
    expect(() =>
      validateEnv({
        ...baseEnvironment(),
        ENABLE_TEST_REGISTRATION_OTP: 'false',
        TEST_REGISTRATION_OTP: '123456',
        SMART_OTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      }),
    ).toThrow(
      'TEST_REGISTRATION_OTP requires ENABLE_TEST_REGISTRATION_OTP=true',
    );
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
