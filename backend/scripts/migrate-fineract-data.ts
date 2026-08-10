import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { randomUUID } from 'crypto';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const connection = app.get<Connection>(getConnectionToken());
  const usersCollection = connection.db!.collection('users');
  const fineractClientsCollection = connection.db!.collection('fineract_clients');
  const savingsAccountsCollection = connection.db!.collection('savings_accounts');

  console.log('Starting migration...');

  // Find users that have fineractClientId set
  const users = await usersCollection.find({ fineractClientId: { $ne: null } }).toArray();
  
  console.log(`Found ${users.length} users with Fineract data to migrate.`);

  let successCount = 0;
  let failureCount = 0;

  for (const user of users) {
    try {
      const now = new Date();

      // Upsert Fineract Client mapping
      await fineractClientsCollection.updateOne(
        { userId: user.id },
        {
          $set: {
            accountNo: user.fineractAccountNo ?? null,
            activatedAt: user.fineractActivatedAt ?? null,
            clientId: String(user.fineractClientId),
            externalId: user.fineractExternalId ?? user.id,
            officeId: user.fineractOfficeId ?? null,
            status: user.fineractStatus ?? 'ACTIVE',
            syncStatus: 'SYNCED',
            lastSyncedAt: now,
            updatedAt: now,
          },
          $setOnInsert: {
            _id: user._id, // use the same object id for simplicity, or we can generate one. Best let Mongo generate _id and set id=uuid.
            id: randomUUID(),
            createdAt: now,
          },
        },
        { upsert: true }
      );

      // Upsert Savings Account mapping if it exists
      if (user.fineractSavingsAccountId) {
        await savingsAccountsCollection.updateOne(
          { userId: user.id, fineractSavingsAccountId: String(user.fineractSavingsAccountId) },
          {
            $set: {
              fineractClientId: String(user.fineractClientId),
              fineractProductId: user.fineractSavingsProductId ?? null,
              accountNo: null, // Assuming not saved in user
              status: 'ACTIVE',
              activatedAt: user.fineractActivatedAt ?? null,
              updatedAt: now,
            },
            $setOnInsert: {
              id: randomUUID(),
              createdAt: now,
            },
          },
          { upsert: true }
        );
      }
      
      successCount++;
    } catch (error) {
      console.error(`Failed to migrate user ${user.id}:`, error);
      failureCount++;
    }
  }

  console.log(`Migration completed. Success: ${successCount}, Failures: ${failureCount}`);
  await app.close();
  process.exit(0);
}

bootstrap();
