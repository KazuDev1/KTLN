import 'dotenv/config';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import { createConnection, type Connection, type Model } from 'mongoose';
import { validate } from 'class-validator';
import {
  UpdateStaffRoleDto,
  UpdateStaffStatusDto,
} from './dto/staff-management.dto';
import { StaffUser, StaffUserSchema } from './schemas/staff-user.schema';
import {
  StaffRefreshToken,
  StaffRefreshTokenSchema,
} from './schemas/staff-refresh-token.schema';
import { StaffUserService } from './staff-user.service';

const enabled =
  process.env.STAFF_ADMIN_SAFETY_MONGO_TEST === '1' ? describe : describe.skip;

enabled(
  'StaffUserService last-admin safety on an isolated local Mongo replica set',
  () => {
    let connection: Connection;
    let staffUsers: Model<StaffUser>;
    let refreshTokens: Model<StaffRefreshToken>;
    let auditLogs: Model<AuditLog>;
    let service: StaffUserService;
    const databaseName = `staff_admin_safety_test_${Date.now()}_${process.pid}`;

    beforeAll(async () => {
      const uri = process.env.MONGODB_URI;
      if (!uri || process.env.NODE_ENV === 'production') {
        throw new Error('BLOCKED_BY_SAFE_LOCAL_TEST_DATABASE_CONFIGURATION');
      }
      const host = new URL(uri).hostname;
      if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
        throw new Error('BLOCKED_BY_NONLOCAL_MONGO_HOST');
      }
      if (!/^staff_admin_safety_test_\d+_\d+$/.test(databaseName)) {
        throw new Error('BLOCKED_BY_UNSAFE_TEST_DATABASE_NAME');
      }

      connection = await createConnection(uri, {
        dbName: databaseName,
        serverSelectionTimeoutMS: 5000,
      }).asPromise();
      const topology = await connection.db!.admin().command({ hello: 1 });
      if (!topology.setName || !topology.isWritablePrimary) {
        throw new Error('BLOCKED_BY_MONGO_TRANSACTION_UNAVAILABLE');
      }

      staffUsers = connection.model<StaffUser>(StaffUser.name, StaffUserSchema);
      refreshTokens = connection.model<StaffRefreshToken>(
        StaffRefreshToken.name,
        StaffRefreshTokenSchema,
      );
      auditLogs = connection.model<AuditLog>(AuditLog.name, AuditLogSchema);
      service = new StaffUserService(staffUsers, refreshTokens, auditLogs, {
        compare: () => Promise.resolve(false),
        hash: () => Promise.resolve('test-only-password-hash'),
      });
    }, 15000);

    beforeEach(async () => {
      await staffUsers.deleteMany({});
      await refreshTokens.deleteMany({});
      await auditLogs.deleteMany({});
    });

    afterAll(async () => {
      if (!connection) return;
      if (/^staff_admin_safety_test_\d+_\d+$/.test(connection.name)) {
        await Promise.all([
          staffUsers.deleteMany({}),
          refreshTokens.deleteMany({}),
          auditLogs.deleteMany({}),
        ]);
      }
      await connection.close();
    });

    async function createStaff(
      id: string,
      role: 'ADMIN' | 'EMPLOYEE',
      status: 'ACTIVE' | 'DISABLED' = 'ACTIVE',
    ) {
      return staffUsers.create({
        email: `${id}@example.invalid`,
        fullName: id,
        id,
        passwordHash: 'test-only-password-hash',
        role,
        status,
      });
    }

    it.each(['ADMIN', 'EMPLOYEE'] as const)(
      'creates a safe %s account and records its audit outcome',
      async (role) => {
        await createStaff('admin-1', 'ADMIN');

        const created = await service.create(
          {
            email: '  New.Staff@Example.Invalid  ',
            fullName: '  New Staff  ',
            initialPassword: 'LongPassword!1',
            role,
          },
          'admin-1',
        );

        expect(created).toMatchObject({
          email: 'new.staff@example.invalid',
          fullName: 'New Staff',
          role,
          status: 'ACTIVE',
        });
        expect(created).not.toHaveProperty('passwordHash');
        expect(created).not.toHaveProperty('initialPassword');
        const audit = await auditLogs
          .findOne({ action: 'STAFF_USER_CREATED' })
          .lean()
          .exec();
        expect(audit).toMatchObject({
          action: 'STAFF_USER_CREATED',
          actorUserId: 'admin-1',
          metadata: {
            after: { role, status: 'ACTIVE' },
            before: null,
          },
          result: 'SUCCESS',
          targetId: created.id,
          targetType: 'STAFF_USER',
        });
        expect(JSON.stringify(audit)).not.toContain('LongPassword!1');
        expect(JSON.stringify(audit)).not.toContain('test-only-password-hash');
      },
    );

    it('does not create a duplicate email or claim a successful audit', async () => {
      await createStaff('admin-1', 'ADMIN');
      await createStaff('employee-1', 'EMPLOYEE');

      await expect(
        service.create(
          {
            email: 'employee-1@example.invalid',
            fullName: 'Another Employee',
            initialPassword: 'LongPassword!1',
            role: 'EMPLOYEE',
          },
          'admin-1',
        ),
      ).rejects.toMatchObject({ code: ErrorCode.DUPLICATE_RESOURCE });
      await expect(staffUsers.countDocuments({})).resolves.toBe(2);
      await expect(
        auditLogs.findOne({ action: 'STAFF_USER_CREATED' }).lean(),
      ).resolves.toBeNull();
    });

    it('allows promotion and demotion of another administrator while a survivor remains', async () => {
      await createStaff('admin-1', 'ADMIN');
      await createStaff('admin-2', 'ADMIN');
      await createStaff('employee-1', 'EMPLOYEE');

      const promoted = await service.updateRole(
        'employee-1',
        'ADMIN',
        'admin-1',
      );
      expect(promoted.role).toBe('ADMIN');
      await expect(
        auditLogs
          .findOne({
            action: 'STAFF_USER_ROLE_UPDATED',
            targetId: 'employee-1',
          })
          .lean(),
      ).resolves.toMatchObject({
        metadata: {
          after: { role: 'ADMIN', status: 'ACTIVE' },
          before: { role: 'EMPLOYEE', status: 'ACTIVE' },
        },
        result: 'SUCCESS',
      });

      const demoted = await service.updateRole(
        'admin-2',
        'EMPLOYEE',
        'admin-1',
      );
      expect(demoted.role).toBe('EMPLOYEE');
      await expect(
        staffUsers.countDocuments({ role: 'ADMIN', status: 'ACTIVE' }),
      ).resolves.toBe(2);
    });

    it('blocks self-demotion and self-disable without changing the account', async () => {
      const admin = await createStaff('admin-1', 'ADMIN');

      await expect(
        service.updateRole('admin-1', 'EMPLOYEE', 'admin-1'),
      ).rejects.toMatchObject({
        code: ErrorCode.STAFF_ADMIN_SELF_DEMOTION_FORBIDDEN,
      });
      await expect(
        service.updateStatus('admin-1', 'DISABLED', 'admin-1'),
      ).rejects.toMatchObject({ code: ErrorCode.STAFF_SELF_DISABLE_FORBIDDEN });

      const unchanged = await staffUsers.findOne({ id: 'admin-1' }).exec();
      expect(unchanged?.role).toBe(admin.role);
      expect(unchanged?.status).toBe('ACTIVE');
    });

    it('blocks removal of an active admin when no other active admin exists', async () => {
      await createStaff('admin-1', 'ADMIN');

      await expect(
        service.updateRole('admin-1', 'EMPLOYEE', 'stale-admin-actor'),
      ).rejects.toMatchObject({ code: ErrorCode.STAFF_LAST_ADMIN_REQUIRED });
      await expect(
        service.updateStatus('admin-1', 'DISABLED', 'stale-admin-actor'),
      ).rejects.toMatchObject({ code: ErrorCode.STAFF_LAST_ADMIN_REQUIRED });

      await expect(
        staffUsers.countDocuments({ role: 'ADMIN', status: 'ACTIVE' }),
      ).resolves.toBe(1);
    });

    it('allows disabling another account and an admin when another active admin remains', async () => {
      await createStaff('admin-1', 'ADMIN');
      await createStaff('admin-2', 'ADMIN');
      await createStaff('employee-1', 'EMPLOYEE');

      await expect(
        service.updateStatus('employee-1', 'DISABLED', 'admin-1'),
      ).resolves.toMatchObject({ status: 'DISABLED' });
      await expect(
        service.updateStatus('admin-2', 'DISABLED', 'admin-1'),
      ).resolves.toMatchObject({ status: 'DISABLED' });
      await expect(
        staffUsers.countDocuments({ role: 'ADMIN', status: 'ACTIVE' }),
      ).resolves.toBe(1);
    });

    it('rolls back a staff mutation when its required audit write fails', async () => {
      await createStaff('admin-1', 'ADMIN');
      await createStaff('admin-2', 'ADMIN');
      jest
        .spyOn(auditLogs, 'create')
        .mockRejectedValueOnce(new Error('test-only audit failure'));

      await expect(
        service.updateRole('admin-2', 'EMPLOYEE', 'admin-1'),
      ).rejects.toMatchObject({
        code: ErrorCode.STAFF_AUDIT_WRITE_FAILED,
      });

      await expect(
        staffUsers.findOne({ id: 'admin-2' }).lean(),
      ).resolves.toMatchObject({ role: 'ADMIN', status: 'ACTIVE' });
      await expect(
        auditLogs.findOne({ action: 'STAFF_USER_ROLE_UPDATED' }).lean(),
      ).resolves.toBeNull();
    });

    it('serializes concurrent demotions so at least one active admin survives', async () => {
      await createStaff('admin-1', 'ADMIN');
      await createStaff('admin-2', 'ADMIN');

      const results = await Promise.allSettled([
        service.updateRole('admin-2', 'EMPLOYEE', 'admin-1'),
        service.updateRole('admin-1', 'EMPLOYEE', 'admin-2'),
      ]);

      expect(results.some((result) => result.status === 'fulfilled')).toBe(
        true,
      );
      await expect(
        staffUsers.countDocuments({ role: 'ADMIN', status: 'ACTIVE' }),
      ).resolves.toBeGreaterThanOrEqual(1);
    });

    it('serializes concurrent admin deactivations so one active admin survives', async () => {
      await createStaff('admin-1', 'ADMIN');
      await createStaff('admin-2', 'ADMIN');

      const results = await Promise.allSettled([
        service.updateStatus('admin-2', 'DISABLED', 'admin-1'),
        service.updateStatus('admin-1', 'DISABLED', 'admin-2'),
      ]);

      expect(results.some((result) => result.status === 'fulfilled')).toBe(
        true,
      );
      await expect(
        staffUsers.countDocuments({ role: 'ADMIN', status: 'ACTIVE' }),
      ).resolves.toBeGreaterThanOrEqual(1);
    });

    it('reports a conflicting account update without partially changing it', async () => {
      await createStaff('admin-1', 'ADMIN');

      let error: unknown;
      try {
        await service.updateRole('missing', 'EMPLOYEE', 'admin-1');
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(AppException);
      expect(error).toMatchObject({ code: ErrorCode.USER_NOT_FOUND });
      await expect(staffUsers.countDocuments({})).resolves.toBe(1);
    });

    it('rejects role and status values outside the fixed staff catalog', async () => {
      const invalidRole = Object.assign(new UpdateStaffRoleDto(), {
        role: 'SUPER_ADMIN',
      });
      const invalidStatus = Object.assign(new UpdateStaffStatusDto(), {
        status: 'LOCKED',
      });

      await expect(validate(invalidRole)).resolves.not.toHaveLength(0);
      await expect(validate(invalidStatus)).resolves.not.toHaveLength(0);
      await expect(staffUsers.countDocuments({})).resolves.toBe(0);
    });
  },
);
