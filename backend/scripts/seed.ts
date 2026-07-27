import 'dotenv/config';
import { createConnection } from 'mongoose';
import { Pbkdf2PasswordHasher } from '../src/common/utils/pbkdf2-password-hasher.service';
import {
  PermissionDefinition,
  PermissionDefinitionSchema,
  RoleDefinition,
  RoleDefinitionSchema,
  User,
  UserSchema,
} from '../src/infrastructure/database/schemas/database.schemas';
import { seedAuthData } from '../src/infrastructure/database/seeds/auth.seed';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required for database seed`);
  return value;
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Seed is disabled in production');
  }
  const connection = await createConnection(requireEnv('MONGODB_URI'), {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  try {
    await seedAuthData(
      {
        permissions: connection.model(
          PermissionDefinition.name,
          PermissionDefinitionSchema,
        ),
        roles: connection.model(RoleDefinition.name, RoleDefinitionSchema),
        users: connection.model(User.name, UserSchema),
      },
      new Pbkdf2PasswordHasher(),
      {
        adminEmail: requireEnv('SEED_ADMIN_EMAIL'),
        adminName: process.env.SEED_ADMIN_NAME ?? 'Development Admin',
        adminPassword: requireEnv('SEED_ADMIN_PASSWORD'),
      },
    );
    console.info('MongoDB seed completed');
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Seed failed');
  process.exitCode = 1;
});
