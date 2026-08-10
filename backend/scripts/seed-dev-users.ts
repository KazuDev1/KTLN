import 'dotenv/config';
import { createConnection } from 'mongoose';
import { Pbkdf2PasswordHasher } from '../src/common/utils/pbkdf2-password-hasher.service';
import { seedDevelopmentUsers } from '../src/infrastructure/database/seeds/development-users.seed';
import { P2pDevelopmentCredential, P2pDevelopmentCredentialSchema } from '../src/modules/auth/schemas/p2p-development-credential.schema';
import { BorrowerProfile, BorrowerProfileSchema } from '../src/modules/borrower/schemas/borrower-profile.schema';
import { InvestorProfile, InvestorProfileSchema } from '../src/modules/investor/schemas/investor-profile.schema';
import { User, UserSchema } from '../src/modules/users/schemas/user.schema';

function assertNonProduction(): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Development user seed is disabled in production');
  }
}

function requireMongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  return uri;
}

async function main(): Promise<void> {
  assertNonProduction();
  const connection = await createConnection(requireMongoUri(), {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  try {
    const result = await seedDevelopmentUsers(
      {
        borrowerProfiles: connection.model<BorrowerProfile>(
          BorrowerProfile.name,
          BorrowerProfileSchema,
        ),
        credentials: connection.model<P2pDevelopmentCredential>(
          P2pDevelopmentCredential.name,
          P2pDevelopmentCredentialSchema,
        ),
        investorProfiles: connection.model<InvestorProfile>(
          InvestorProfile.name,
          InvestorProfileSchema,
        ),
        users: connection.model<User>(User.name, UserSchema),
      },
      new Pbkdf2PasswordHasher(),
      {
        borrowerEmail: process.env.SEED_BORROWER_EMAIL ?? 'borrower@p2p.local',
        borrowerPassword:
          process.env.SEED_BORROWER_PASSWORD ?? 'TestClient123@',
        investorEmail: process.env.SEED_INVESTOR_EMAIL ?? 'investor@p2p.local',
        investorPassword:
          process.env.SEED_INVESTOR_PASSWORD ?? 'TestClient123@',
      },
    );
    console.info(`Development users seeded: ${result.createdOrUpdated}`);
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Development user seed failed',
  );
  process.exitCode = 1;
});
