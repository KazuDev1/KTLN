import 'dotenv/config';
import { createConnection } from 'mongoose';
import { Pbkdf2PasswordHasher } from '../src/common/utils/pbkdf2-password-hasher.service';
import { StaffUser, StaffUserSchema } from '../src/modules/staff/schemas/staff-user.schema';

function requireEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function main(): Promise<void> {
  const uri = requireEnvironment('MONGODB_URI');
  const email = requireEnvironment('STAFF_ADMIN_EMAIL').toLowerCase();
  const password = requireEnvironment('STAFF_ADMIN_PASSWORD');
  if (password.length < 12) {
    throw new Error('STAFF_ADMIN_PASSWORD must be at least 12 characters');
  }
  const fullName = process.env.STAFF_ADMIN_FULL_NAME?.trim() || 'Platform Administrator';
  const connection = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  try {
    const hasher = new Pbkdf2PasswordHasher();
    const staffUsers = connection.model<StaffUser>(StaffUser.name, StaffUserSchema);
    await staffUsers.updateOne(
      { email },
      {
        $set: {
          email,
          fullName,
          passwordHash: await hasher.hash(password),
          role: 'ADMIN',
          status: 'ACTIVE',
        },
      },
      { runValidators: true, upsert: true },
    );
    console.info(`Staff administrator ensured for ${email}`);
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
