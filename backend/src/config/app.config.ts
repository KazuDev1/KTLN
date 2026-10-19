import { registerAs } from '@nestjs/config';
import { acceptanceMode } from './admin-acceptance';

export const appConfig = registerAs('app', () => ({
  acceptanceMode: acceptanceMode(),
  allowAdminDatabaseReset: (() => {
    const environment = process.env.NODE_ENV ?? 'development';
    return (
      environment !== 'production' &&
      (environment === 'development' ||
        environment === 'test' ||
        process.env.ALLOW_ADMIN_DATABASE_RESET === 'true')
    );
  })(),
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  docsEnabled:
    (process.env.SWAGGER_ENABLED ??
      (process.env.NODE_ENV === 'production' ? 'false' : 'true')) === 'true',
  docsPath: process.env.SWAGGER_PATH ?? 'docs',
  environment: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
}));

export const authConfig = registerAs('auth', () => ({
  jwtSecret: process.env.JWT_SECRET,
  passwordResetOtpDeliveryApiKey:
    process.env.PASSWORD_RESET_OTP_DELIVERY_API_KEY,
  passwordResetOtpDeliveryUrl: process.env.PASSWORD_RESET_OTP_DELIVERY_URL,
  registrationTestOtpEnabled:
    process.env.ENABLE_TEST_REGISTRATION_OTP === 'true',
  registrationTestOtpValue: process.env.TEST_REGISTRATION_OTP,
  staffRefreshCookieDomain: process.env.AUTH_STAFF_REFRESH_COOKIE_DOMAIN,
  staffRefreshCookieName:
    process.env.AUTH_STAFF_REFRESH_COOKIE_NAME ?? 'p2p_staff_refresh',
  staffRefreshCookieSameSite:
    process.env.AUTH_STAFF_REFRESH_COOKIE_SAME_SITE ??
    (process.env.NODE_ENV === 'production' ? 'none' : 'lax'),
  smartOtpEncryptionKey: process.env.SMART_OTP_ENCRYPTION_KEY,
  testOtpEnabled: process.env.AUTH_TEST_OTP_ENABLED === 'true',
  testOtpValue: process.env.AUTH_TEST_OTP_VALUE,
}));

export const databaseConfig = registerAs('database', () => ({
  dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
  uri: process.env.MONGODB_URI,
}));

export const integrationsConfig = registerAs('integrations', () => ({
  creditScoringApiTimeoutMs: Number(
    process.env.CREDIT_SCORING_API_TIMEOUT_MS ?? 5_000,
  ),
  creditScoringApiUrl: process.env.CREDIT_SCORING_API_URL,
  creditScoringInternalApiKey: process.env.CREDIT_SCORING_INTERNAL_API_KEY,
  creditScoringProvider:
    process.env.CREDIT_SCORING_PROVIDER ??
    (process.env.CREDIT_SCORING_API_URL ? 'http' : 'development'),
  ekycProvider: process.env.EKYC_PROVIDER ?? 'remote',
  ekycWebhookSecret: process.env.EKYC_WEBHOOK_SECRET,
  fineractProvider: process.env.FINERACT_PROVIDER ?? 'development',
  fineractAuthMode: process.env.FINERACT_AUTH_MODE ?? 'basic',
  fineractOverdueChargeId: process.env.FINERACT_OVERDUE_CHARGE_ID,
  fineractPlatformFeeChargeId: process.env.FINERACT_PLATFORM_FEE_CHARGE_ID,
  fineractPlatformRevenueSavingsAccountId:
    process.env.FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID,
  fineractSettlementClientId: process.env.FINERACT_SETTLEMENT_CLIENT_ID,
  fineractSettlementSavingsAccountId:
    process.env.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID,
  devDefaultSavingsBalance: process.env.DEV_DEFAULT_SAVINGS_BALANCE,
  identityProvider: process.env.IDENTITY_PROVIDER,
  smartCaBaseUrl: process.env.SMART_CA_BASE_URL,
  smartCaEnabled: process.env.SMART_CA_ENABLED === 'true',
  smartCaTokenUrl: process.env.SMART_CA_TOKEN_URL,
  smartCaCallbackUrl: process.env.SMART_CA_CALLBACK_URL,
  smartCaClientId: process.env.SMART_CA_CLIENT_ID,
  smartCaClientSecret: process.env.SMART_CA_CLIENT_SECRET,
  smartCaEnvironment: process.env.SMART_CA_ENVIRONMENT ?? 'development',
  smartCaProvider: process.env.SMART_CA_PROVIDER ?? 'mock',
}));

export const storageConfig = registerAs('storage', () => ({
  accessKey: process.env.MINIO_ACCESS_KEY,
  endpoint: process.env.MINIO_ENDPOINT,
  contractBucket: process.env.MINIO_CONTRACT_BUCKET ?? 'loan-contract-private',
  ekycBucket: process.env.MINIO_EKYC_BUCKET ?? 'ekyc-private',
  supportingDocumentBucket:
    process.env.MINIO_LOAN_DOCUMENT_BUCKET ?? 'loan-document-private',
  maxSupportingDocumentSizeBytes: Number(
    process.env.LOAN_SUPPORTING_DOCUMENT_MAX_SIZE_BYTES ?? 10 * 1024 * 1024,
  ),
  maxSupportingDocuments: Number(
    process.env.LOAN_SUPPORTING_DOCUMENT_MAX_FILES ?? 5,
  ),
  maxEkycFileSizeBytes: Number(
    process.env.EKYC_MAX_FILE_SIZE_BYTES ?? 10 * 1024 * 1024,
  ),
  secretKey: process.env.MINIO_SECRET_KEY,
  signedUrlTtlSeconds: Number(process.env.MINIO_SIGNED_URL_TTL_SECONDS ?? 300),
}));

export const firebaseConfig = registerAs('firebase', () => ({
  clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_PRIVATE_KEY,
  projectId: process.env.FIREBASE_PROJECT_ID,
  serviceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH,
}));
