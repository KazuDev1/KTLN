import 'dotenv/config';
import { createConnection } from 'mongoose';
import { StaffRolePolicySchema } from '../src/modules/auth/schemas/staff-role-policy.schema';
import { AuditLogSchema } from '../src/infrastructure/database/schemas/audit/audit-log.schema';
import { reviewPermissions } from '../src/common/security/review-permissions';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw Error('Missing MongoDB configuration');
  const db = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    autoCreate: false,
    autoIndex: false,
  }).asPromise();
  try {
    const roles = db.model('StaffRolePolicy', StaffRolePolicySchema);
    const audit = db.model('AuditLog', AuditLogSchema);
    const action = 'ADMIN_REVIEW_PERMISSIONS_MIGRATED';
    await db.transaction(async (session) => {
      const admin = await roles.findById('ADMIN').session(session).lean();
      if (!admin || (await audit.exists({ action }).session(session))) return;
      const rules = Object.values(reviewPermissions);
      if (rules.some(([, grant]) => admin.permissions.includes(grant))) return;
      const grants = rules
        .filter(([read]) => admin.permissions.includes(read))
        .map(([, grant]) => grant);
      console.info({ grants, revision: admin.revision });
      if (!grants.length || !process.argv.includes('--apply')) return;
      const result = await roles.updateOne(
        { _id: 'ADMIN', revision: admin.revision },
        {
          $inc: { revision: 1 },
          $addToSet: { permissions: { $each: grants } },
          $set: { updatedBy: 'migration-review-v1' },
        },
        { session },
      );
      if (!result.modifiedCount) throw Error('Role changed');
      await audit.create(
        [
          {
            action,
            targetType: 'STAFF_ROLE',
            targetId: 'ADMIN',
            result: 'SUCCESS',
            metadata: { grants, revision: admin.revision + 1 },
          },
        ],
        { session },
      );
    });
  } finally {
    await db.close();
  }
}
void main().catch(() => {
  console.error('Review migration failed');
  process.exitCode = 1;
});
