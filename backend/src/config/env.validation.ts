type RawEnv = Record<string, unknown>;

export interface EnvironmentVariables {
  CORS_ORIGIN?: string;
  DATABASE_URL?: string;
  JWT_SECRET?: string;
  NODE_ENV: 'development' | 'test' | 'staging' | 'production';
  PORT: number;
  SEED_ADMIN_EMAIL?: string;
  SEED_ADMIN_NAME?: string;
  SEED_ADMIN_PASSWORD?: string;
  SWAGGER_ENABLED?: string;
  SWAGGER_PATH?: string;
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
  const databaseUrl = readOptionalString(config.DATABASE_URL);
  const swaggerEnabled = readOptionalString(config.SWAGGER_ENABLED);
  const swaggerPath = readOptionalString(config.SWAGGER_PATH);
  const jwtSecret = readOptionalString(config.JWT_SECRET);
  const seedAdminEmail = readOptionalString(config.SEED_ADMIN_EMAIL);
  const seedAdminName = readOptionalString(config.SEED_ADMIN_NAME);
  const seedAdminPassword = readOptionalString(config.SEED_ADMIN_PASSWORD);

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

  if (databaseUrl !== undefined && !databaseUrl.startsWith('postgresql://')) {
    errors.push('DATABASE_URL must be a PostgreSQL connection string');
  }

  if (seedAdminEmail !== undefined && !seedAdminEmail.includes('@')) {
    errors.push('SEED_ADMIN_EMAIL must be a valid email address');
  }

  if (seedAdminName !== undefined && seedAdminName.trim().length < 2) {
    errors.push('SEED_ADMIN_NAME must be at least 2 characters');
  }

  if (seedAdminPassword !== undefined && seedAdminPassword.length < 8) {
    errors.push('SEED_ADMIN_PASSWORD must be at least 8 characters');
  }

  if (errors.length > 0) {
    throw new Error(`Environment validation failed: ${errors.join('; ')}`);
  }

  return {
    CORS_ORIGIN: corsOrigin,
    DATABASE_URL: databaseUrl,
    JWT_SECRET: jwtSecret,
    NODE_ENV: nodeEnv as EnvironmentVariables['NODE_ENV'],
    PORT: port,
    SEED_ADMIN_EMAIL: seedAdminEmail,
    SEED_ADMIN_NAME: seedAdminName,
    SEED_ADMIN_PASSWORD: seedAdminPassword,
    SWAGGER_ENABLED: swaggerEnabled,
    SWAGGER_PATH: swaggerPath,
  };
}
