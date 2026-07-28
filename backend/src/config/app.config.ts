import { registerAs } from '@nestjs/config';

export const appConfig = registerAs('app', () => ({
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  docsEnabled: process.env.SWAGGER_ENABLED !== 'false',
  docsPath: process.env.SWAGGER_PATH ?? 'docs',
  environment: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
}));

export const authConfig = registerAs('auth', () => ({
  jwtSecret: process.env.JWT_SECRET ?? 'local-development-jwt-secret',
  registrationTestOtp: process.env.REGISTRATION_TEST_OTP ?? '123456',
}));

export const databaseConfig = registerAs('database', () => ({
  dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
  uri: process.env.MONGODB_URI,
}));

export const seedConfig = registerAs('seed', () => ({
  adminEmail: process.env.SEED_ADMIN_EMAIL,
  adminName: process.env.SEED_ADMIN_NAME,
  adminPassword: process.env.SEED_ADMIN_PASSWORD,
}));

export const integrationsConfig = registerAs('integrations', () => ({
  ekycProvider: process.env.EKYC_PROVIDER ?? 'remote',
  fineractProvider: process.env.FINERACT_PROVIDER ?? 'development',
  identityProvider: process.env.IDENTITY_PROVIDER ?? 'development',
}));

export const firebaseConfig = registerAs('firebase', () => ({
  clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_PRIVATE_KEY,
  projectId: process.env.FIREBASE_PROJECT_ID,
  serviceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH,
}));
