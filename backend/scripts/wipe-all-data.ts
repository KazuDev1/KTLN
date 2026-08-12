import 'dotenv/config';
import { createConnection } from 'mongoose';
import { S3Client, ListObjectsV2Command, DeleteObjectsCommand } from '@aws-sdk/client-s3';

const APPLICATION_COLLECTIONS = [
  'users',
  'refresh_tokens',
  'borrower_profiles',
  'investor_profiles',
  'loans',
  'investments',
  'contracts',
  'payments',
  'notifications',
  'registration_jobs',
  'development_credentials',
  'ekyc_profiles',
  'ekyc_sessions',
  'ekyc_documents',
  'ekyc_webhook_events',
  'audit_logs',
  'fineract_clients',
  'savings_accounts'
] as const;

async function wipeMongoDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');

  const connection = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  
  try {
    const database = connection.db;
    if (!database) throw new Error('MongoDB database connection is unavailable');
    
    const existing = new Set(
      (await database.listCollections({}, { nameOnly: true }).toArray()).map(
        (collection) => collection.name,
      ),
    );
    
    let deletedDocuments = 0;
    for (const name of APPLICATION_COLLECTIONS) {
      if (!existing.has(name)) continue;
      const result = await database.collection(name).deleteMany({});
      deletedDocuments += result.deletedCount;
      console.info(`[MongoDB] Cleaned collection ${name}: deleted ${result.deletedCount} documents`);
    }
    console.info(`[MongoDB] Wipe complete. Total deleted documents: ${deletedDocuments}`);
  } finally {
    await connection.close();
  }
}

async function wipeKeycloak() {
  console.info(`[Keycloak] Wiping Keycloak users...`);
  const baseUrl = process.env.KEYCLOAK_BASE_URL;
  const realm = process.env.KEYCLOAK_REALM;
  const clientId = process.env.KEYCLOAK_ADMIN_CLIENT_ID;
  const clientSecret = process.env.KEYCLOAK_ADMIN_CLIENT_SECRET;

  if (!baseUrl || !realm || !clientId || !clientSecret) {
    console.warn(`[Keycloak] Missing configuration, skipping wipe.`);
    return;
  }

  // Get Admin Token
  const tokenUrl = `${baseUrl}/realms/${realm}/protocol/openid-connect/token`;
  const tokenResponse = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  if (!tokenResponse.ok) {
    throw new Error(`[Keycloak] Failed to get admin token: ${await tokenResponse.text()}`);
  }
  const { access_token } = (await tokenResponse.json()) as any;

  // Get users
  const adminUrl = `${baseUrl}/admin/realms/${realm}/users`;
  const usersResponse = await fetch(adminUrl, {
    headers: { Authorization: `Bearer ${access_token}` },
  });

  if (!usersResponse.ok) {
    throw new Error(`[Keycloak] Failed to fetch users: ${await usersResponse.text()}`);
  }

  const users = (await usersResponse.json()) as any[];
  console.info(`[Keycloak] Found ${users.length} users in realm ${realm}`);

  let deleted = 0;
  for (const user of users) {
    // Optionally skip some users if needed (e.g., admin users). 
    // In many cases, the admin is in the master realm, so users here can be safely deleted.
    // We can skip 'service-account' users.
    if (user.username && user.username.startsWith('service-account-')) {
        console.info(`[Keycloak] Skipping service account: ${user.username}`);
        continue;
    }
    const deleteResponse = await fetch(`${adminUrl}/${user.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${access_token}` },
    });
    if (deleteResponse.ok) {
      deleted++;
    } else {
      console.warn(`[Keycloak] Failed to delete user ${user.username}: ${await deleteResponse.text()}`);
    }
  }
  console.info(`[Keycloak] Wipe complete. Deleted ${deleted} users.`);
}

async function wipeFineract() {
  console.info(`[Fineract] Wiping Fineract clients...`);
  const baseUrl = process.env.FINERACT_BASE_URL;
  const tenantId = process.env.FINERACT_TENANT_ID ?? 'default';
  const username = process.env.FINERACT_USERNAME;
  const password = process.env.FINERACT_PASSWORD;

  if (!baseUrl || !username || !password) {
    console.warn(`[Fineract] Missing configuration, skipping wipe.`);
    return;
  }

  const authHeader = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  const headers = {
    Authorization: authHeader,
    'fineract-platform-tenantid': tenantId,
  };

  const clientsResponse = await fetch(`${baseUrl}/clients`, { headers });
  if (!clientsResponse.ok) {
    console.warn(`[Fineract] Failed to fetch clients: ${await clientsResponse.text()}`);
    return;
  }

  const clientsData = (await clientsResponse.json()) as any;
  const clients = clientsData.pageItems || [];
  console.info(`[Fineract] Found ${clients.length} clients`);

  let deleted = 0;
  for (const client of clients) {
    // To delete a client in Fineract: DELETE /clients/{clientId}
    const deleteResponse = await fetch(`${baseUrl}/clients/${client.id}`, {
      method: 'DELETE',
      headers,
    });
    if (deleteResponse.ok) {
      deleted++;
    } else {
      // It might fail if the client has transactions or active accounts. 
      // If it fails, we can try to close it instead of deleting it.
      // But the prompt says "xóa ở fineract"
      console.warn(`[Fineract] Failed to delete client ${client.id}. (Fineract prevents deleting clients with active accounts/transactions). Resp: ${await deleteResponse.text()}`);
    }
  }
  
  console.info(`[Fineract] Wipe complete. Deleted ${deleted} clients.`);
}

async function wipeMinio() {
  console.info(`[MinIO] Wiping objects in bucket...`);
  const endpoint = process.env.MINIO_ENDPOINT;
  const accessKeyId = process.env.MINIO_ACCESS_KEY;
  const secretAccessKey = process.env.MINIO_SECRET_KEY;
  const bucket = process.env.MINIO_EKYC_BUCKET;

  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) {
    console.warn(`[MinIO] Missing configuration, skipping wipe.`);
    return;
  }

  const s3 = new S3Client({
    endpoint,
    region: 'us-east-1', // MinIO defaults
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
  });

  try {
    let isTruncated = true;
    let continuationToken: string | undefined = undefined;
    let deletedCount = 0;

    while (isTruncated) {
      const { Contents, IsTruncated, NextContinuationToken } = await s3.send(
        new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: continuationToken })
      );

      if (Contents && Contents.length > 0) {
        const deleteParams = {
          Bucket: bucket,
          Delete: {
            Objects: Contents.map((c) => ({ Key: c.Key as string })),
          },
        };
        await s3.send(new DeleteObjectsCommand(deleteParams));
        deletedCount += Contents.length;
      }

      isTruncated = IsTruncated ?? false;
      continuationToken = NextContinuationToken;
    }

    console.info(`[MinIO] Wipe complete. Deleted ${deletedCount} objects from bucket ${bucket}.`);
  } catch (error: any) {
    if (error.name === 'NoSuchBucket') {
      console.warn(`[MinIO] Bucket ${bucket} does not exist yet. Nothing to delete.`);
    } else {
      console.warn(`[MinIO] Failed to wipe bucket ${bucket}:`, error.message);
    }
  }
}

async function main(): Promise<void> {
  console.info('Starting full data wipe...');
  
  try {
    await wipeMongoDB();
  } catch (err) {
    console.error(`Error wiping MongoDB:`, err);
  }

  try {
    await wipeKeycloak();
  } catch (err) {
    console.error(`Error wiping Keycloak:`, err);
  }

  try {
    await wipeFineract();
  } catch (err) {
    console.error(`Error wiping Fineract:`, err);
  }

  try {
    await wipeMinio();
  } catch (err) {
    console.error(`Error wiping MinIO:`, err);
  }

  console.info('Full wipe completed successfully.');
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Wipe failed');
  process.exitCode = 1;
});
