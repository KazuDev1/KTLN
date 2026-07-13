import { PrismaClient } from '@prisma/client';
import { Pbkdf2PasswordHasher } from '../src/common/utils/pbkdf2-password-hasher.service';
import { seedAuthData } from '../src/infrastructure/database/seeds/auth.seed';

function requireEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is required for database seed`);
  }

  return value;
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  const passwordHasher = new Pbkdf2PasswordHasher();

  try {
    await seedAuthData(prisma, passwordHasher, {
      adminEmail: requireEnv('SEED_ADMIN_EMAIL'),
      adminName: process.env.SEED_ADMIN_NAME ?? 'Development Admin',
      adminPassword: requireEnv('SEED_ADMIN_PASSWORD'),
    });
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
