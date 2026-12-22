import 'dotenv/config';
import { isEmail } from 'class-validator';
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
  if (!isEmail(email)) throw new Error('Invalid STAFF_ADMIN_EMAIL');
  const password = process.env.STAFF_ADMIN_PASSWORD ?? '';
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && !['--check', '--set-password'].includes(args[0]))) {
    throw new Error('Expected --check or --set-password');
  }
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
    const filter = { email, role: 'ADMIN', status: 'ACTIVE' } as const;
    const existing = await staffUsers.findOne({ email }).select('+passwordHash');
    if (existing && (existing.role !== 'ADMIN' || existing.status !== 'ACTIVE')) {
      throw new Error('Refusing to change role or reactivate an account');
    }
    if (args[0] === '--set-password') {
      if (!existing) throw new Error('Admin not found');
      await staffUsers.updateOne(
        { ...filter, _id: existing._id, passwordHash: existing.passwordHash },
        { $set: { passwordHash: await hasher.hash(password) } },
        { runValidators: true },
      );
    } else if (!existing && !args.length) {
      await staffUsers.create({ ...filter, fullName, passwordHash: await hasher.hash(password) });
    }
    const admin = await staffUsers.findOne(filter).select('+passwordHash');
    if (!admin || !(await hasher.compare(password, admin.passwordHash))) {
      throw new Error('Admin verification failed. Use --set-password to explicitly reset an active admin.');
    }
    console.info(`Verified active administrator: ${email}`);
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
