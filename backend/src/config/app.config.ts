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
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || undefined,
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  geminiTimeoutMs: Number(process.env.GEMINI_TIMEOUT_MS ?? 12_000),
  ekycProvider: process.env.EKYC_PROVIDER ?? 'remote',
  ekycWebhookSecret: process.env.EKYC_WEBHOOK_SECRET,
  fineractProvider: process.env.FINERACT_PROVIDER ?? 'development',
  fineractAuthMode: process.env.FINERACT_AUTH_MODE ?? 'basic',
  fineractOverdueChargeId: process.env.FINERACT_OVERDUE_CHARGE_ID,
  fineractLoanRescheduleReasonId:
    process.env.FINERACT_LOAN_RESCHEDULE_REASON_ID,
  fineractPlatformFeeChargeId: process.env.FINERACT_PLATFORM_FEE_CHARGE_ID,
  fineractPlatformRevenueSavingsAccountId:
    process.env.FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID,
  fineractSettlementClientId: process.env.FINERACT_SETTLEMENT_CLIENT_ID,
  fineractSettlementSavingsAccountId:
    process.env.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID,
  devDefaultSavingsBalance: process.env.DEV_DEFAULT_SAVINGS_BALANCE,
  identityProvider: process.env.IDENTITY_PROVIDER,
  smartCaAuthorizationUrl:
    process.env.SMART_CA_AUTHORIZATION_URL ??
    (process.env.SMART_CA_BASE_URL
      ? `${process.env.SMART_CA_BASE_URL.replace(/\/$/, '')}/auth/authorize`
      : undefined),
  smartCaBaseUrl: process.env.SMART_CA_BASE_URL,
  smartCaClientId: process.env.SMART_CA_CLIENT_ID,
  smartCaClientSecret: process.env.SMART_CA_CLIENT_SECRET,
  smartCaEnvironment: process.env.SMART_CA_ENVIRONMENT ?? 'development',
  smartCaNotifyUrl: process.env.SMART_CA_NOTIFY_URL,
  smartCaOauthRedirectUri: process.env.SMART_CA_OAUTH_REDIRECT_URI,
  smartCaPollingIntervalMs: Number(
    process.env.SMART_CA_POLLING_INTERVAL_MS ?? 5_000,
  ),
  smartCaProvider: process.env.SMART_CA_PROVIDER ?? 'mock',
  smartCaRequestTimeoutMs: Number(
    process.env.SMART_CA_REQUEST_TIMEOUT_MS ?? 15_000,
  ),
  smartCaResourceBaseUrl:
    process.env.SMART_CA_RESOURCE_BASE_URL ?? process.env.SMART_CA_BASE_URL,
  smartCaTokenUrl:
    process.env.SMART_CA_TOKEN_URL ??
    (process.env.SMART_CA_BASE_URL
      ? `${process.env.SMART_CA_BASE_URL.replace(/\/$/, '')}/auth/token`
      : undefined),
  smartCaTransactionTimeoutMs: Number(
    process.env.SMART_CA_TRANSACTION_TIMEOUT_MS ?? 300_000,
  ),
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
