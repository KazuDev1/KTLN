import { acceptanceMode } from './admin-acceptance';
type RawEnv = Record<string, unknown>;

export interface EnvironmentVariables {
  CORS_ORIGIN?: string;
  MONGODB_DB_NAME?: string;
  MONGODB_URI: string;
  ALLOW_STANDALONE_MONGO_DEV?: string;
  JWT_SECRET?: string;
  NODE_ENV: 'development' | 'test' | 'staging' | 'production';
  PORT: number;
  SWAGGER_ENABLED?: string;
  SWAGGER_PATH?: string;
  IDENTITY_PROVIDER?: string;
  FINERACT_PROVIDER?: string;
  FINERACT_AUTH_MODE?: 'basic' | 'oauth';
  FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID?: string;
  FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID?: string;
  FINERACT_SETTLEMENT_CLIENT_ID?: string;
  DEV_DEFAULT_SAVINGS_BALANCE?: string;
  FINERACT_PLATFORM_FEE_CHARGE_ID?: string;
  FINERACT_OVERDUE_CHARGE_ID?: string;
  FINERACT_LOAN_RESCHEDULE_REASON_ID?: string;
  FINERACT_PLATFORM_FEE_RATE?: string;
  FINERACT_PLATFORM_FEE_NAME?: string;
  EKYC_PROVIDER?: string;
  EKYC_WEBHOOK_SECRET?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  FIREBASE_SERVICE_ACCOUNT_PATH?: string;
  AUTH_TEST_OTP_ENABLED?: string;
  AUTH_TEST_OTP_VALUE?: string;
  ENABLE_TEST_REGISTRATION_OTP?: string;
  TEST_REGISTRATION_OTP?: string;
  PASSWORD_RESET_OTP_DELIVERY_URL?: string;
  PASSWORD_RESET_OTP_DELIVERY_API_KEY?: string;
  AUTH_STAFF_REFRESH_COOKIE_NAME?: string;
  AUTH_STAFF_REFRESH_COOKIE_DOMAIN?: string;
  AUTH_STAFF_REFRESH_COOKIE_SAME_SITE?: string;
  SMART_OTP_ENCRYPTION_KEY?: string;
  MINIO_ENDPOINT?: string;
  MINIO_ACCESS_KEY?: string;
  MINIO_SECRET_KEY?: string;
  MINIO_EKYC_BUCKET?: string;
  EKYC_INTERNAL_API_KEY?: string;
  EKYC_BASE_URL?: string;
  BLOCKCHAIN_ENABLED?: string;
  BLOCKCHAIN_GATEWAY_URL?: string;
  BLOCKCHAIN_GATEWAY_AUTH_TOKEN?: string;
  BLOCKCHAIN_REQUEST_TIMEOUT_MS?: string;
  CREDIT_SCORING_PROVIDER?: string;
  CREDIT_SCORING_API_URL?: string;
  CREDIT_SCORING_API_TIMEOUT_MS?: string;
  CREDIT_SCORING_INTERNAL_API_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_TIMEOUT_MS?: string;
  SMART_CA_PROVIDER?: string;
  SMART_CA_ENVIRONMENT?: string;
  SMART_CA_CLIENT_ID?: string;
  SMART_CA_CLIENT_SECRET?: string;
  SMART_CA_BASE_URL?: string;
  SMART_CA_AUTHORIZATION_URL?: string;
  SMART_CA_TOKEN_URL?: string;
  SMART_CA_RESOURCE_BASE_URL?: string;
  SMART_CA_OAUTH_REDIRECT_URI?: string;
  SMART_CA_NOTIFY_URL?: string;
  SMART_CA_REQUEST_TIMEOUT_MS?: string;
  SMART_CA_POLLING_INTERVAL_MS?: string;
  SMART_CA_TRANSACTION_TIMEOUT_MS?: string;
}

const validNodeEnvironments = [
  'development',
  'test',
  'staging',
  'production',
] as const;

function readOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function validateEnv(config: RawEnv): EnvironmentVariables {
  acceptanceMode(config);
  const nodeEnv = readOptionalString(config.NODE_ENV) ?? 'development';
  const port = Number(config.PORT ?? 3000);
  const corsOrigin = readOptionalString(config.CORS_ORIGIN);
  const mongoDbName =
    readOptionalString(config.MONGODB_DB_NAME) ?? 'p2p_lending';
  const mongoDbUri = readOptionalString(config.MONGODB_URI);
  const allowStandalone =
    readOptionalString(config.ALLOW_STANDALONE_MONGO_DEV) ?? 'false';
  const swaggerEnabled = readOptionalString(config.SWAGGER_ENABLED);
  const swaggerPath = readOptionalString(config.SWAGGER_PATH);
  const jwtSecret = readOptionalString(config.JWT_SECRET);
  const identityProvider =
    readOptionalString(config.IDENTITY_PROVIDER) ?? 'development';
  const fineractProvider =
    readOptionalString(config.FINERACT_PROVIDER) ?? 'development';
  const fineractAuthMode =
    readOptionalString(config.FINERACT_AUTH_MODE) ?? 'basic';
  const overdueChargeId = readOptionalString(config.FINERACT_OVERDUE_CHARGE_ID);
  const loanRescheduleReasonId = readOptionalString(
    config.FINERACT_LOAN_RESCHEDULE_REASON_ID,
  );
  const settlementSavingsAccountId = readOptionalString(
    config.FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID,
  );
  const platformRevenueSavingsAccountId = readOptionalString(
    config.FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID,
  );
  const platformFeeChargeId = readOptionalString(
    config.FINERACT_PLATFORM_FEE_CHARGE_ID,
  );
  const settlementClientId = readOptionalString(
    config.FINERACT_SETTLEMENT_CLIENT_ID,
  );
  const devDefaultSavingsBalance = readOptionalString(
    config.DEV_DEFAULT_SAVINGS_BALANCE,
  );
  const ekycProvider = readOptionalString(config.EKYC_PROVIDER) ?? 'remote';
  const ekycWebhookSecret = readOptionalString(config.EKYC_WEBHOOK_SECRET);
  const firebaseProjectId = readOptionalString(config.FIREBASE_PROJECT_ID);
  const firebaseClientEmail = readOptionalString(config.FIREBASE_CLIENT_EMAIL);
  const firebasePrivateKey = readOptionalString(config.FIREBASE_PRIVATE_KEY);
  const firebaseServiceAccountPath = readOptionalString(
    config.FIREBASE_SERVICE_ACCOUNT_PATH,
  );
  const authTestOtpEnabled = readOptionalString(config.AUTH_TEST_OTP_ENABLED);
  const authTestOtpValue = readOptionalString(config.AUTH_TEST_OTP_VALUE);
  const testRegistrationOtpEnabled = readOptionalString(
    config.ENABLE_TEST_REGISTRATION_OTP,
  );
  const testRegistrationOtp = readOptionalString(config.TEST_REGISTRATION_OTP);
  const passwordResetOtpDeliveryUrl = readOptionalString(
    config.PASSWORD_RESET_OTP_DELIVERY_URL,
  );
  const passwordResetOtpDeliveryApiKey = readOptionalString(
    config.PASSWORD_RESET_OTP_DELIVERY_API_KEY,
  );
  const staffRefreshCookieName = readOptionalString(
    config.AUTH_STAFF_REFRESH_COOKIE_NAME,
  );
  const staffRefreshCookieDomain = readOptionalString(
    config.AUTH_STAFF_REFRESH_COOKIE_DOMAIN,
  );
  const staffRefreshCookieSameSite = readOptionalString(
    config.AUTH_STAFF_REFRESH_COOKIE_SAME_SITE,
  );
  const smartOtpEncryptionKey = readOptionalString(
    config.SMART_OTP_ENCRYPTION_KEY,
  );
  const minioEndpoint = readOptionalString(config.MINIO_ENDPOINT);
  const minioAccessKey = readOptionalString(config.MINIO_ACCESS_KEY);
  const minioSecretKey = readOptionalString(config.MINIO_SECRET_KEY);
  const minioBucket = readOptionalString(config.MINIO_EKYC_BUCKET);
  const ekycInternalApiKey = readOptionalString(config.EKYC_INTERNAL_API_KEY);
  const ekycBaseUrl = readOptionalString(config.EKYC_BASE_URL);
  const blockchainEnabled = readOptionalString(config.BLOCKCHAIN_ENABLED);
  const blockchainGatewayUrl = readOptionalString(
    config.BLOCKCHAIN_GATEWAY_URL,
  );
  const blockchainGatewayAuthToken = readOptionalString(
    config.BLOCKCHAIN_GATEWAY_AUTH_TOKEN,
  );
  const blockchainRequestTimeoutMs = readOptionalString(
    config.BLOCKCHAIN_REQUEST_TIMEOUT_MS,
  );
  const creditScoringApiUrl = readOptionalString(config.CREDIT_SCORING_API_URL);
  const creditScoringApiTimeoutMs = readOptionalString(
    config.CREDIT_SCORING_API_TIMEOUT_MS,
  );
  const creditScoringInternalApiKey = readOptionalString(
    config.CREDIT_SCORING_INTERNAL_API_KEY,
  );
  const geminiApiKey = readOptionalString(config.GEMINI_API_KEY);
  const geminiModel = readOptionalString(config.GEMINI_MODEL);
  const geminiTimeoutMs = readOptionalString(config.GEMINI_TIMEOUT_MS);
  const smartCaProvider =
    readOptionalString(config.SMART_CA_PROVIDER) ?? 'mock';
  const smartCaEnvironment =
    readOptionalString(config.SMART_CA_ENVIRONMENT) ?? 'development';
  const smartCaClientId = readOptionalString(config.SMART_CA_CLIENT_ID);
  const smartCaClientSecret = readOptionalString(config.SMART_CA_CLIENT_SECRET);
  const smartCaBaseUrl = readOptionalString(config.SMART_CA_BASE_URL);
  const smartCaAuthorizationUrl =
    readOptionalString(config.SMART_CA_AUTHORIZATION_URL) ??
    (smartCaBaseUrl
      ? `${smartCaBaseUrl.replace(/\/$/, '')}/auth/authorize`
      : undefined);
  const smartCaTokenUrl =
    readOptionalString(config.SMART_CA_TOKEN_URL) ??
    (smartCaBaseUrl
      ? `${smartCaBaseUrl.replace(/\/$/, '')}/auth/token`
      : undefined);
  const smartCaResourceBaseUrl =
    readOptionalString(config.SMART_CA_RESOURCE_BASE_URL) ?? smartCaBaseUrl;
  const smartCaOauthRedirectUri = readOptionalString(
    config.SMART_CA_OAUTH_REDIRECT_URI,
  );
  const smartCaNotifyUrl = readOptionalString(config.SMART_CA_NOTIFY_URL);
  const smartCaRequestTimeoutMs =
    readOptionalString(config.SMART_CA_REQUEST_TIMEOUT_MS) ?? '15000';
  const smartCaPollingIntervalMs =
    readOptionalString(config.SMART_CA_POLLING_INTERVAL_MS) ?? '5000';
  const smartCaTransactionTimeoutMs =
    readOptionalString(config.SMART_CA_TRANSACTION_TIMEOUT_MS) ?? '300000';
  const creditScoringProvider =
    readOptionalString(config.CREDIT_SCORING_PROVIDER) ??
    (creditScoringApiUrl ? 'http' : 'development');

  const errors: string[] = [];
  const isProductionLike = nodeEnv === 'production' || nodeEnv === 'staging';

  if (
    !validNodeEnvironments.includes(nodeEnv as EnvironmentVariables['NODE_ENV'])
  ) {
    errors.push(`NODE_ENV must be one of: ${validNodeEnvironments.join(', ')}`);
  }
  if (!['true', 'false'].includes(allowStandalone)) {
    errors.push('ALLOW_STANDALONE_MONGO_DEV must be true or false');
  } else if (allowStandalone === 'true' && config.NODE_ENV !== 'development') {
    errors.push(
      'ALLOW_STANDALONE_MONGO_DEV requires explicit NODE_ENV=development',
    );
  }

  if (fineractAuthMode !== 'basic' && fineractAuthMode !== 'oauth') {
    errors.push('FINERACT_AUTH_MODE must be either "basic" or "oauth"');
  }

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    errors.push('PORT must be an integer between 1 and 65535');
  }

  if (
    swaggerEnabled !== undefined &&
    swaggerEnabled !== 'true' &&
    swaggerEnabled !== 'false'
  ) {
    errors.push('SWAGGER_ENABLED must be either "true" or "false"');
  }

  if (swaggerPath !== undefined && swaggerPath.trim().length === 0) {
    errors.push('SWAGGER_PATH cannot be empty');
  }

  if (nodeEnv === 'production' && !jwtSecret) {
    errors.push('JWT_SECRET is required in production');
  } else if (
    nodeEnv === 'production' &&
    jwtSecret &&
    (jwtSecret.length < 32 || isKnownWeakSecret(jwtSecret))
  ) {
    errors.push(
      'JWT_SECRET must be a non-default value of at least 32 characters in production',
    );
  }

  if (
    authTestOtpEnabled !== undefined &&
    authTestOtpEnabled !== 'true' &&
    authTestOtpEnabled !== 'false'
  ) {
    errors.push('AUTH_TEST_OTP_ENABLED must be either "true" or "false"');
  }
  if (authTestOtpEnabled === 'true') {
    if (isProductionLike) {
      errors.push(
        'AUTH_TEST_OTP_ENABLED must be disabled in staging and production',
      );
    }
    if (!authTestOtpValue || !/^\d{6}$/.test(authTestOtpValue)) {
      errors.push(
        'AUTH_TEST_OTP_VALUE must contain exactly 6 digits when AUTH_TEST_OTP_ENABLED=true',
      );
    }
  } else if (authTestOtpValue !== undefined) {
    errors.push('AUTH_TEST_OTP_VALUE requires AUTH_TEST_OTP_ENABLED=true');
  }

  if (
    testRegistrationOtpEnabled !== undefined &&
    testRegistrationOtpEnabled !== 'true' &&
    testRegistrationOtpEnabled !== 'false'
  ) {
    errors.push(
      'ENABLE_TEST_REGISTRATION_OTP must be either "true" or "false"',
    );
  }
  if (testRegistrationOtpEnabled === 'true') {
    if (!testRegistrationOtp || !/^\d{6}$/.test(testRegistrationOtp)) {
      errors.push(
        'TEST_REGISTRATION_OTP must contain exactly 6 digits when ENABLE_TEST_REGISTRATION_OTP=true',
      );
    }
  } else if (testRegistrationOtp) {
    errors.push(
      'TEST_REGISTRATION_OTP requires ENABLE_TEST_REGISTRATION_OTP=true',
    );
  }

  if (
    staffRefreshCookieSameSite !== undefined &&
    !['lax', 'strict', 'none'].includes(staffRefreshCookieSameSite)
  ) {
    errors.push(
      'AUTH_STAFF_REFRESH_COOKIE_SAME_SITE must be lax, strict or none',
    );
  }
  if (
    staffRefreshCookieName !== undefined &&
    !/^[A-Za-z0-9_-]+$/.test(staffRefreshCookieName)
  ) {
    errors.push('AUTH_STAFF_REFRESH_COOKIE_NAME contains invalid characters');
  }
  if (
    staffRefreshCookieDomain !== undefined &&
    /[\s/]/.test(staffRefreshCookieDomain)
  ) {
    errors.push('AUTH_STAFF_REFRESH_COOKIE_DOMAIN is invalid');
  }

  if (isProductionLike) {
    if (
      !corsOrigin ||
      corsOrigin.split(',').some((origin) => origin.trim() === '*')
    ) {
      errors.push(
        'CORS_ORIGIN must contain explicit allowed origins in staging and production',
      );
    } else if (
      corsOrigin.split(',').some((origin) => !/^https:\/\//.test(origin.trim()))
    ) {
      errors.push(
        'CORS_ORIGIN must use HTTPS origins in staging and production',
      );
    }
    if (nodeEnv === 'production' && swaggerEnabled !== 'false') {
      errors.push('SWAGGER_ENABLED must be false in production');
    }
    if (!passwordResetOtpDeliveryUrl || !passwordResetOtpDeliveryApiKey) {
      errors.push(
        'PASSWORD_RESET_OTP_DELIVERY_URL and PASSWORD_RESET_OTP_DELIVERY_API_KEY are required in staging and production',
      );
    }
  }
  if (
    passwordResetOtpDeliveryUrl !== undefined &&
    !/^https?:\/\//.test(passwordResetOtpDeliveryUrl)
  ) {
    errors.push('PASSWORD_RESET_OTP_DELIVERY_URL must be an HTTP(S) URL');
  }
  if (
    isProductionLike &&
    passwordResetOtpDeliveryUrl &&
    !/^https:\/\//.test(passwordResetOtpDeliveryUrl)
  ) {
    errors.push(
      'PASSWORD_RESET_OTP_DELIVERY_URL must use HTTPS in staging and production',
    );
  }

  if (!smartOtpEncryptionKey) {
    errors.push('SMART_OTP_ENCRYPTION_KEY is required');
  } else if (!isValidAes256Key(smartOtpEncryptionKey)) {
    errors.push(
      'SMART_OTP_ENCRYPTION_KEY must be a canonical base64-encoded 32-byte key',
    );
  }
  if (
    nodeEnv === 'production' &&
    smartOtpEncryptionKey &&
    isWeakAesKey(smartOtpEncryptionKey)
  ) {
    errors.push(
      'SMART_OTP_ENCRYPTION_KEY must not use a default or low-entropy value in production',
    );
  }

  if (nodeEnv === 'production' && identityProvider !== 'keycloak') {
    errors.push('IDENTITY_PROVIDER must be keycloak in production');
  }
  if (nodeEnv === 'production' && fineractProvider !== 'fineract') {
    errors.push('FINERACT_PROVIDER must be fineract in production');
  }
  if (fineractProvider === 'fineract' && !settlementSavingsAccountId) {
    errors.push(
      'FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID is required when FINERACT_PROVIDER=fineract',
    );
  }
  if (fineractProvider === 'fineract' && !platformRevenueSavingsAccountId) {
    errors.push(
      'FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID is required when FINERACT_PROVIDER=fineract',
    );
  }
  if (fineractProvider === 'fineract' && !platformFeeChargeId) {
    errors.push(
      'FINERACT_PLATFORM_FEE_CHARGE_ID is required when FINERACT_PROVIDER=fineract',
    );
  }
  if (fineractProvider === 'fineract' && !overdueChargeId) {
    errors.push(
      'FINERACT_OVERDUE_CHARGE_ID is required when FINERACT_PROVIDER=fineract; configure an active VND Loan penalty charge from Fineract GET /charges',
    );
  }
  if (fineractProvider === 'fineract' && !loanRescheduleReasonId) {
    errors.push(
      'FINERACT_LOAN_RESCHEDULE_REASON_ID is required when FINERACT_PROVIDER=fineract',
    );
  }
  if (
    settlementSavingsAccountId !== undefined &&
    !/^\d+$/.test(settlementSavingsAccountId)
  ) {
    errors.push('FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID must be numeric');
  }
  if (
    platformRevenueSavingsAccountId !== undefined &&
    !/^\d+$/.test(platformRevenueSavingsAccountId)
  ) {
    errors.push('FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID must be numeric');
  }
  if (
    settlementSavingsAccountId &&
    platformRevenueSavingsAccountId &&
    settlementSavingsAccountId === platformRevenueSavingsAccountId
  ) {
    errors.push(
      'FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID must differ from FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID',
    );
  }
  if (platformFeeChargeId !== undefined && !/^\d+$/.test(platformFeeChargeId)) {
    errors.push('FINERACT_PLATFORM_FEE_CHARGE_ID must be numeric');
  }
  if (settlementClientId !== undefined && !/^\d+$/.test(settlementClientId)) {
    errors.push('FINERACT_SETTLEMENT_CLIENT_ID must be numeric');
  }
  if (
    devDefaultSavingsBalance !== undefined &&
    (!/^\d+(?:\.\d{1,2})?$/.test(devDefaultSavingsBalance) ||
      Number(devDefaultSavingsBalance) < 0)
  ) {
    errors.push('DEV_DEFAULT_SAVINGS_BALANCE must be a non-negative amount');
  }
  if (!['development', 'http', 'disabled'].includes(creditScoringProvider)) {
    errors.push(
      'CREDIT_SCORING_PROVIDER must be either "development", "http" or "disabled"',
    );
  }
  if (overdueChargeId && !/^\d+$/.test(overdueChargeId)) {
    errors.push(
      'FINERACT_OVERDUE_CHARGE_ID must be a numeric Fineract charge ID',
    );
  }
  if (loanRescheduleReasonId && !/^\d+$/.test(loanRescheduleReasonId)) {
    errors.push(
      'FINERACT_LOAN_RESCHEDULE_REASON_ID must be a numeric Fineract code value ID',
    );
  }
  if (nodeEnv === 'production' && creditScoringProvider !== 'http') {
    errors.push('CREDIT_SCORING_PROVIDER must be http in production');
  }
  if (!['mock', 'vnpt'].includes(smartCaProvider)) {
    errors.push('SMART_CA_PROVIDER must be either "mock" or "vnpt"');
  }
  if (!['development', 'production'].includes(smartCaEnvironment)) {
    errors.push(
      'SMART_CA_ENVIRONMENT must be either "development" or "production"',
    );
  }
  if (nodeEnv === 'production' && smartCaProvider !== 'vnpt') {
    errors.push('SMART_CA_PROVIDER must be vnpt in production');
  }
  if (nodeEnv === 'production' && smartCaEnvironment !== 'production') {
    errors.push(
      'SMART_CA_ENVIRONMENT must be production when NODE_ENV=production',
    );
  }
  if (smartCaProvider === 'vnpt') {
    if (
      !smartCaClientId ||
      !smartCaClientSecret ||
      !smartCaAuthorizationUrl ||
      !smartCaTokenUrl ||
      !smartCaResourceBaseUrl ||
      !smartCaOauthRedirectUri
    ) {
      errors.push(
        'SMART_CA_CLIENT_ID, SMART_CA_CLIENT_SECRET, SmartCA service URLs and SMART_CA_OAUTH_REDIRECT_URI are required when SMART_CA_PROVIDER=vnpt',
      );
    }
    const smartCaUrls = [
      ['SMART_CA_AUTHORIZATION_URL', smartCaAuthorizationUrl],
      ['SMART_CA_TOKEN_URL', smartCaTokenUrl],
      ['SMART_CA_RESOURCE_BASE_URL', smartCaResourceBaseUrl],
      ['SMART_CA_OAUTH_REDIRECT_URI', smartCaOauthRedirectUri],
      ['SMART_CA_NOTIFY_URL', smartCaNotifyUrl],
    ] as const;
    for (const [name, value] of smartCaUrls) {
      if (value && !/^https?:\/\//.test(value)) {
        errors.push(`${name} must be an HTTP(S) URL`);
      }
      if (isProductionLike && value && !/^https:\/\//.test(value)) {
        errors.push(`${name} must use HTTPS in staging and production`);
      }
    }
  }
  for (const [name, value, minimum] of [
    ['SMART_CA_REQUEST_TIMEOUT_MS', smartCaRequestTimeoutMs, 1000],
    ['SMART_CA_POLLING_INTERVAL_MS', smartCaPollingIntervalMs, 1000],
    ['SMART_CA_TRANSACTION_TIMEOUT_MS', smartCaTransactionTimeoutMs, 10000],
  ] as const) {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < minimum) {
      errors.push(
        `${name} must be an integer greater than or equal to ${minimum}`,
      );
    }
  }
  if (
    creditScoringApiUrl !== undefined &&
    !/^https?:\/\//.test(creditScoringApiUrl)
  ) {
    errors.push('CREDIT_SCORING_API_URL must be an HTTP(S) URL');
  }
  if (creditScoringProvider === 'http' && !creditScoringApiUrl) {
    errors.push(
      'CREDIT_SCORING_API_URL is required when CREDIT_SCORING_PROVIDER=http',
    );
  }
  if (nodeEnv === 'production' && !creditScoringInternalApiKey) {
    errors.push('CREDIT_SCORING_INTERNAL_API_KEY is required in production');
  }
  if (
    isProductionLike &&
    creditScoringApiUrl &&
    !/^https:\/\//.test(creditScoringApiUrl)
  ) {
    errors.push(
      'CREDIT_SCORING_API_URL must use HTTPS in staging and production',
    );
  }
  if (
    creditScoringApiTimeoutMs !== undefined &&
    (!/^\d+$/.test(creditScoringApiTimeoutMs) ||
      Number(creditScoringApiTimeoutMs) < 500 ||
      Number(creditScoringApiTimeoutMs) > 60_000)
  ) {
    errors.push(
      'CREDIT_SCORING_API_TIMEOUT_MS must be an integer between 500 and 60000 milliseconds',
    );
  }
  if (ekycProvider !== 'remote') {
    errors.push(
      'EKYC_PROVIDER must be remote; simulated eKYC is not available at runtime',
    );
  }
  if (nodeEnv === 'production' && !ekycWebhookSecret) {
    errors.push('EKYC_WEBHOOK_SECRET is required in production');
  }
  if (nodeEnv === 'production') {
    if (!firebaseProjectId)
      errors.push('FIREBASE_PROJECT_ID is required in production');
    if (Boolean(firebaseClientEmail) !== Boolean(firebasePrivateKey)) {
      errors.push(
        'FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY must be configured together',
      );
    }
    if (
      !firebaseServiceAccountPath &&
      !firebaseClientEmail &&
      !readOptionalString(config.GOOGLE_APPLICATION_CREDENTIALS)
    ) {
      errors.push('Firebase Admin credentials are required in production');
    }
  } else if (Boolean(firebaseClientEmail) !== Boolean(firebasePrivateKey)) {
    errors.push(
      'FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY must be configured together',
    );
  }

  if (!mongoDbUri) {
    errors.push('MONGODB_URI is required');
  } else if (
    !mongoDbUri.startsWith('mongodb://') &&
    !mongoDbUri.startsWith('mongodb+srv://')
  ) {
    errors.push('MONGODB_URI must be a valid MongoDB connection string');
  }

  if (!/^[a-zA-Z0-9_-]+$/.test(mongoDbName)) {
    errors.push('MONGODB_DB_NAME contains invalid characters');
  }
  if (!minioEndpoint || !minioAccessKey || !minioSecretKey || !minioBucket) {
    errors.push(
      'MINIO_ENDPOINT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY and MINIO_EKYC_BUCKET are required',
    );
  }
  if (!ekycInternalApiKey) {
    errors.push('EKYC_INTERNAL_API_KEY is required');
  }
  if (
    blockchainEnabled !== undefined &&
    blockchainEnabled !== 'true' &&
    blockchainEnabled !== 'false'
  ) {
    errors.push('BLOCKCHAIN_ENABLED must be either "true" or "false"');
  }
  if (
    blockchainGatewayUrl !== undefined &&
    !/^https?:\/\//.test(blockchainGatewayUrl)
  ) {
    errors.push('BLOCKCHAIN_GATEWAY_URL must be an HTTP(S) URL');
  }
  if (blockchainEnabled === 'true' && !blockchainGatewayUrl) {
    errors.push(
      'BLOCKCHAIN_GATEWAY_URL is required when BLOCKCHAIN_ENABLED=true',
    );
  }
  if (blockchainEnabled === 'true' && !blockchainGatewayAuthToken) {
    errors.push(
      'BLOCKCHAIN_GATEWAY_AUTH_TOKEN is required when BLOCKCHAIN_ENABLED=true',
    );
  }
  if (
    blockchainEnabled === 'true' &&
    isProductionLike &&
    blockchainGatewayUrl
  ) {
    try {
      const gatewayUrl = new URL(blockchainGatewayUrl);
      const loopbackHost =
        gatewayUrl.hostname === 'localhost' ||
        gatewayUrl.hostname === '127.0.0.1' ||
        gatewayUrl.hostname === '[::1]';
      if (!loopbackHost && gatewayUrl.protocol !== 'https:') {
        errors.push(
          'BLOCKCHAIN_GATEWAY_URL must use HTTPS outside loopback in staging and production',
        );
      }
    } catch {
      // The generic URL format check below reports invalid URLs.
    }
  }
  if (
    blockchainEnabled === 'true' &&
    blockchainGatewayAuthToken &&
    (blockchainGatewayAuthToken.length < 32 ||
      /\s/.test(blockchainGatewayAuthToken))
  ) {
    errors.push(
      'BLOCKCHAIN_GATEWAY_AUTH_TOKEN must be at least 32 characters and contain no whitespace',
    );
  }
  if (
    blockchainRequestTimeoutMs !== undefined &&
    (!/^\d+$/.test(blockchainRequestTimeoutMs) ||
      Number(blockchainRequestTimeoutMs) < 1000)
  ) {
    errors.push(
      'BLOCKCHAIN_REQUEST_TIMEOUT_MS must be an integer of at least 1000 milliseconds',
    );
  }
  if (!ekycBaseUrl || !/^https?:\/\//.test(ekycBaseUrl)) {
    errors.push('EKYC_BASE_URL must be an HTTP(S) URL');
  }
  if (isProductionLike && ekycBaseUrl && !/^https:\/\//.test(ekycBaseUrl)) {
    errors.push('EKYC_BASE_URL must use HTTPS in staging and production');
  }

  if (errors.length > 0) {
    throw new Error(`Environment validation failed: ${errors.join('; ')}`);
  }

  return {
    CORS_ORIGIN: corsOrigin,
    MONGODB_DB_NAME: mongoDbName,
    MONGODB_URI: mongoDbUri as string,
    ALLOW_STANDALONE_MONGO_DEV: allowStandalone,
    JWT_SECRET: jwtSecret,
    NODE_ENV: nodeEnv as EnvironmentVariables['NODE_ENV'],
    PORT: port,
    SWAGGER_ENABLED: swaggerEnabled,
    SWAGGER_PATH: swaggerPath,
    IDENTITY_PROVIDER: identityProvider,
    FINERACT_PROVIDER: fineractProvider,
    FINERACT_AUTH_MODE:
      fineractAuthMode as EnvironmentVariables['FINERACT_AUTH_MODE'],
    FINERACT_SETTLEMENT_SAVINGS_ACCOUNT_ID: settlementSavingsAccountId,
    FINERACT_PLATFORM_REVENUE_SAVINGS_ACCOUNT_ID:
      platformRevenueSavingsAccountId,
    FINERACT_SETTLEMENT_CLIENT_ID: settlementClientId,
    DEV_DEFAULT_SAVINGS_BALANCE: devDefaultSavingsBalance,
    FINERACT_PLATFORM_FEE_CHARGE_ID: readOptionalString(platformFeeChargeId),
    FINERACT_OVERDUE_CHARGE_ID: overdueChargeId,
    FINERACT_LOAN_RESCHEDULE_REASON_ID: loanRescheduleReasonId,
    FINERACT_PLATFORM_FEE_RATE: readOptionalString(
      config.FINERACT_PLATFORM_FEE_RATE,
    ),
    FINERACT_PLATFORM_FEE_NAME: readOptionalString(
      config.FINERACT_PLATFORM_FEE_NAME,
    ),
    EKYC_PROVIDER: ekycProvider,
    EKYC_WEBHOOK_SECRET: ekycWebhookSecret,
    FIREBASE_PROJECT_ID: firebaseProjectId,
    FIREBASE_CLIENT_EMAIL: firebaseClientEmail,
    FIREBASE_PRIVATE_KEY: firebasePrivateKey,
    FIREBASE_SERVICE_ACCOUNT_PATH: firebaseServiceAccountPath,
    AUTH_TEST_OTP_ENABLED: authTestOtpEnabled,
    AUTH_TEST_OTP_VALUE: authTestOtpValue,
    ENABLE_TEST_REGISTRATION_OTP: testRegistrationOtpEnabled,
    TEST_REGISTRATION_OTP: testRegistrationOtp,
    PASSWORD_RESET_OTP_DELIVERY_URL: passwordResetOtpDeliveryUrl,
    PASSWORD_RESET_OTP_DELIVERY_API_KEY: passwordResetOtpDeliveryApiKey,
    AUTH_STAFF_REFRESH_COOKIE_NAME: staffRefreshCookieName,
    AUTH_STAFF_REFRESH_COOKIE_DOMAIN: staffRefreshCookieDomain,
    AUTH_STAFF_REFRESH_COOKIE_SAME_SITE: staffRefreshCookieSameSite,
    SMART_OTP_ENCRYPTION_KEY: smartOtpEncryptionKey,
    MINIO_ENDPOINT: minioEndpoint,
    MINIO_ACCESS_KEY: minioAccessKey,
    MINIO_SECRET_KEY: minioSecretKey,
    MINIO_EKYC_BUCKET: minioBucket,
    EKYC_INTERNAL_API_KEY: ekycInternalApiKey,
    EKYC_BASE_URL: ekycBaseUrl,
    BLOCKCHAIN_ENABLED: blockchainEnabled,
    BLOCKCHAIN_GATEWAY_URL: blockchainGatewayUrl,
    BLOCKCHAIN_GATEWAY_AUTH_TOKEN: blockchainGatewayAuthToken,
    BLOCKCHAIN_REQUEST_TIMEOUT_MS: blockchainRequestTimeoutMs,
    CREDIT_SCORING_PROVIDER: creditScoringProvider,
    CREDIT_SCORING_API_URL: creditScoringApiUrl,
    CREDIT_SCORING_API_TIMEOUT_MS: creditScoringApiTimeoutMs,
    CREDIT_SCORING_INTERNAL_API_KEY: creditScoringInternalApiKey,
    GEMINI_API_KEY: geminiApiKey,
    GEMINI_MODEL: geminiModel,
    GEMINI_TIMEOUT_MS: geminiTimeoutMs,
    SMART_CA_PROVIDER: smartCaProvider,
    SMART_CA_ENVIRONMENT: smartCaEnvironment,
    SMART_CA_CLIENT_ID: smartCaClientId,
    SMART_CA_CLIENT_SECRET: smartCaClientSecret,
    SMART_CA_BASE_URL: smartCaBaseUrl,
    SMART_CA_AUTHORIZATION_URL: smartCaAuthorizationUrl,
    SMART_CA_TOKEN_URL: smartCaTokenUrl,
    SMART_CA_RESOURCE_BASE_URL: smartCaResourceBaseUrl,
    SMART_CA_OAUTH_REDIRECT_URI: smartCaOauthRedirectUri,
    SMART_CA_NOTIFY_URL: smartCaNotifyUrl,
    SMART_CA_REQUEST_TIMEOUT_MS: smartCaRequestTimeoutMs,
    SMART_CA_POLLING_INTERVAL_MS: smartCaPollingIntervalMs,
    SMART_CA_TRANSACTION_TIMEOUT_MS: smartCaTransactionTimeoutMs,
  };
}

function isValidAes256Key(value: string): boolean {
  if (
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value,
    )
  ) {
    return false;
  }
  return Buffer.from(value, 'base64').length === 32;
}

function isKnownWeakSecret(value: string): boolean {
  return new Set([
    'change-me',
    'development-secret',
    'jwt-secret',
    'secret',
    'your-secret',
  ]).has(value.trim().toLowerCase());
}

function isWeakAesKey(value: string): boolean {
  const decoded = Buffer.from(value, 'base64');
  return decoded.length !== 32 || decoded.every((byte) => byte === decoded[0]);
}
