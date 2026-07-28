type RawEnv = Record<string, unknown>;

export interface EnvironmentVariables {
  CORS_ORIGIN?: string;
  MONGODB_DB_NAME?: string;
  MONGODB_URI: string;
  JWT_SECRET?: string;
  NODE_ENV: 'development' | 'test' | 'staging' | 'production';
  PORT: number;
  SEED_ADMIN_EMAIL?: string;
  SEED_ADMIN_NAME?: string;
  SEED_ADMIN_PASSWORD?: string;
  SWAGGER_ENABLED?: string;
  SWAGGER_PATH?: string;
  IDENTITY_PROVIDER?: string;
  FINERACT_PROVIDER?: string;
  EKYC_PROVIDER?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  FIREBASE_SERVICE_ACCOUNT_PATH?: string;
  REGISTRATION_TEST_OTP?: string;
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
  const nodeEnv = readOptionalString(config.NODE_ENV) ?? 'development';
  const port = Number(config.PORT ?? 3000);
  const corsOrigin = readOptionalString(config.CORS_ORIGIN);
  const mongoDbName =
    readOptionalString(config.MONGODB_DB_NAME) ?? 'p2p_lending';
  const mongoDbUri = readOptionalString(config.MONGODB_URI);
  const swaggerEnabled = readOptionalString(config.SWAGGER_ENABLED);
  const swaggerPath = readOptionalString(config.SWAGGER_PATH);
  const jwtSecret = readOptionalString(config.JWT_SECRET);
  const seedAdminEmail = readOptionalString(config.SEED_ADMIN_EMAIL);
  const seedAdminName = readOptionalString(config.SEED_ADMIN_NAME);
  const seedAdminPassword = readOptionalString(config.SEED_ADMIN_PASSWORD);
  const identityProvider =
    readOptionalString(config.IDENTITY_PROVIDER) ?? 'development';
  const fineractProvider =
    readOptionalString(config.FINERACT_PROVIDER) ?? 'development';
  const ekycProvider = readOptionalString(config.EKYC_PROVIDER) ?? 'remote';
  const firebaseProjectId = readOptionalString(config.FIREBASE_PROJECT_ID);
  const firebaseClientEmail = readOptionalString(config.FIREBASE_CLIENT_EMAIL);
  const firebasePrivateKey = readOptionalString(config.FIREBASE_PRIVATE_KEY);
  const firebaseServiceAccountPath = readOptionalString(
    config.FIREBASE_SERVICE_ACCOUNT_PATH,
  );
  const registrationTestOtp = readOptionalString(config.REGISTRATION_TEST_OTP);

  const errors: string[] = [];

  if (
    !validNodeEnvironments.includes(nodeEnv as EnvironmentVariables['NODE_ENV'])
  ) {
    errors.push(`NODE_ENV must be one of: ${validNodeEnvironments.join(', ')}`);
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
  }

  if (
    registrationTestOtp !== undefined &&
    !/^\d{6}$/.test(registrationTestOtp)
  ) {
    errors.push('REGISTRATION_TEST_OTP must contain exactly 6 digits');
  }

  if (nodeEnv === 'production' && identityProvider !== 'keycloak') {
    errors.push('IDENTITY_PROVIDER must be keycloak in production');
  }
  if (nodeEnv === 'production' && fineractProvider !== 'fineract') {
    errors.push('FINERACT_PROVIDER must be fineract in production');
  }
  if (ekycProvider !== 'remote') {
    errors.push(
      'EKYC_PROVIDER must be remote; simulated eKYC is not available at runtime',
    );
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

  if (seedAdminEmail !== undefined && !seedAdminEmail.includes('@')) {
    errors.push('SEED_ADMIN_EMAIL must be a valid email address');
  }

  if (seedAdminName !== undefined && seedAdminName.trim().length < 2) {
    errors.push('SEED_ADMIN_NAME must be at least 2 characters');
  }

  if (
    seedAdminPassword !== undefined &&
    nodeEnv === 'production' &&
    seedAdminPassword.length < 8
  ) {
    errors.push('SEED_ADMIN_PASSWORD must be at least 8 characters in production');
  }

  if (errors.length > 0) {
    throw new Error(`Environment validation failed: ${errors.join('; ')}`);
  }

  return {
    CORS_ORIGIN: corsOrigin,
    MONGODB_DB_NAME: mongoDbName,
    MONGODB_URI: mongoDbUri as string,
    JWT_SECRET: jwtSecret,
    NODE_ENV: nodeEnv as EnvironmentVariables['NODE_ENV'],
    PORT: port,
    SEED_ADMIN_EMAIL: seedAdminEmail,
    SEED_ADMIN_NAME: seedAdminName,
    SEED_ADMIN_PASSWORD: seedAdminPassword,
    SWAGGER_ENABLED: swaggerEnabled,
    SWAGGER_PATH: swaggerPath,
    IDENTITY_PROVIDER: identityProvider,
    FINERACT_PROVIDER: fineractProvider,
    EKYC_PROVIDER: ekycProvider,
    FIREBASE_PROJECT_ID: firebaseProjectId,
    FIREBASE_CLIENT_EMAIL: firebaseClientEmail,
    FIREBASE_PRIVATE_KEY: firebasePrivateKey,
    FIREBASE_SERVICE_ACCOUNT_PATH: firebaseServiceAccountPath,
    REGISTRATION_TEST_OTP: registrationTestOtp,
  };
}
