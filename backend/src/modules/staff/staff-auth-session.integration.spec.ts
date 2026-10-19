import 'dotenv/config';
import { JwtService } from '@nestjs/jwt';
import { createConnection, type Connection, type Model } from 'mongoose';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import { ErrorCode } from '@common/constants/error-code.constant';
import {
  StaffRefreshToken,
  StaffRefreshTokenSchema,
} from './schemas/staff-refresh-token.schema';
import { StaffUser, StaffUserSchema } from './schemas/staff-user.schema';
import { StaffAuthService } from './staff-auth.service';
import { StaffUserService } from './staff-user.service';
import { StaffAuthorizationService } from '@modules/auth/staff-authorization.service';
import {
  StaffRolePolicy,
  StaffRolePolicySchema,
} from '@modules/auth/schemas/staff-role-policy.schema';

const enabled =
  process.env.STAFF_ADMIN_SAFETY_MONGO_TEST === '1' ? describe : describe.skip;

enabled(
  'Staff session rotation and revocation on an isolated local Mongo replica set',
  () => {
    let connection: Connection;
    let staffUsers: Model<StaffUser>;
    let refreshTokens: Model<StaffRefreshToken>;
    let auditLogs: Model<AuditLog>;
    let auth: StaffAuthService;
    let staffManagement: StaffUserService;
    const databaseName = `staff_session_safety_test_${Date.now()}_${process.pid}`;
    const jwt = new JwtService({ secret: 'staff-session-test-secret-only' });
    const passwordHasher: PasswordHasher = {
      compare: (raw, hashed) => Promise.resolve(hashed === `test-hash:${raw}`),
      hash: (raw) => Promise.resolve(`test-hash:${raw}`),
    };

    beforeAll(async () => {
      const uri = process.env.MONGODB_URI;
      if (!uri || process.env.NODE_ENV === 'production') {
        throw new Error('BLOCKED_BY_SAFE_LOCAL_TEST_DATABASE_CONFIGURATION');
      }
      const host = new URL(uri).hostname;
      if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
        throw new Error('BLOCKED_BY_NONLOCAL_MONGO_HOST');
      }
      if (!/^staff_session_safety_test_\d+_\d+$/.test(databaseName)) {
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
      auth = new StaffAuthService(
        jwt,
        staffUsers,
        refreshTokens,
        auditLogs,
        passwordHasher,
        new StaffAuthorizationService(
          connection.model(StaffRolePolicy.name, StaffRolePolicySchema),
          auditLogs,
        ),
      );
      staffManagement = new StaffUserService(
        staffUsers,
        refreshTokens,
        auditLogs,
        passwordHasher,
      );
    }, 15000);

    beforeEach(async () => {
      await staffUsers.deleteMany({});
      await refreshTokens.deleteMany({});
      await auditLogs.deleteMany({});
    });

    afterAll(async () => {
      if (!connection) return;
      if (/^staff_session_safety_test_\d+_\d+$/.test(connection.name)) {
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
        passwordHash: 'test-hash:LongPassword!1',
        role,
        status,
      });
    }

    async function login(id: string) {
      return auth.login(`${id}@example.invalid`, 'LongPassword!1');
    }

    it('ties new access and refresh tokens to a persisted session id', async () => {
      await createStaff('employee-1', 'EMPLOYEE');
      const tokens = await login('employee-1');
      const accessPayload = await jwt.verifyAsync<{ sessionId: string }>(
        tokens.accessToken,
      );
      const refreshPayload = await jwt.verifyAsync<{ sessionId: string }>(
        tokens.refreshToken,
      );

      expect(accessPayload.sessionId).toBe(refreshPayload.sessionId);
      const persisted = await refreshTokens
        .findOne({ id: accessPayload.sessionId })
        .select('+tokenHash')
        .lean()
        .exec();
      expect(persisted).toMatchObject({
        id: accessPayload.sessionId,
        revokedAt: null,
        staffUserId: 'employee-1',
      });
      expect(persisted?.tokenHash).toBe(`test-hash:${tokens.refreshToken}`);
      await expect(
        auditLogs.findOne({ action: 'STAFF_LOGIN' }).lean().exec(),
      ).resolves.toMatchObject({
        actorUserId: 'employee-1',
        result: 'SUCCESS',
        targetId: 'employee-1',
        targetType: 'STAFF_USER',
      });
    }, 15000);

    it('does not complete login or persist a session when its audit write fails', async () => {
      await createStaff('employee-1', 'EMPLOYEE');
      jest
        .spyOn(auditLogs, 'create')
        .mockRejectedValueOnce(new Error('test-only audit failure'));

      await expect(login('employee-1')).rejects.toMatchObject({
        code: ErrorCode.STAFF_AUDIT_WRITE_FAILED,
      });
      await expect(
        refreshTokens.countDocuments({ staffUserId: 'employee-1' }),
      ).resolves.toBe(0);
      await expect(
        staffUsers.findOne({ id: 'employee-1' }).lean().exec(),
      ).resolves.toMatchObject({ lastLoginAt: null });
    }, 15000);

    it('allows only one of two concurrent refresh attempts to rotate a token', async () => {
      await createStaff('employee-1', 'EMPLOYEE');
      const initial = await login('employee-1');
      const results = await Promise.allSettled([
        auth.refresh(initial.refreshToken),
        auth.refresh(initial.refreshToken),
      ]);
      const accepted = results.filter(
        (
          result,
        ): result is PromiseFulfilledResult<
          Awaited<ReturnType<typeof auth.refresh>>
        > => result.status === 'fulfilled',
      );
      const rejected = results.filter((result) => result.status === 'rejected');

      expect(accepted).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      await expect(auth.refresh(initial.refreshToken)).rejects.toMatchObject({
        code: ErrorCode.AUTH_REFRESH_TOKEN_INVALID,
      });
      const accessPayload = await jwt.verifyAsync<{ sessionId: string }>(
        accepted[0].value.accessToken,
      );
      await expect(
        refreshTokens.countDocuments({
          id: accessPayload.sessionId,
          revokedAt: null,
        }),
      ).resolves.toBe(1);
      const refreshAudit = await auditLogs
        .findOne({ action: 'STAFF_SESSION_REFRESHED' })
        .lean()
        .exec();
      expect(refreshAudit).toMatchObject({
        actorUserId: 'employee-1',
        metadata: { sessionId: accessPayload.sessionId },
        result: 'SUCCESS',
        targetId: 'employee-1',
        targetType: 'STAFF_USER',
      });
      expect(JSON.stringify(refreshAudit)).not.toContain(
        accepted[0].value.refreshToken,
      );
    }, 20000);

    it('does not rotate a refresh token when required session audit delivery fails', async () => {
      await createStaff('employee-1', 'EMPLOYEE');
      const initial = await login('employee-1');
      const { sessionId } = await jwt.verifyAsync<{ sessionId: string }>(
        initial.accessToken,
      );
      jest
        .spyOn(auditLogs, 'create')
        .mockRejectedValueOnce(new Error('test-only audit failure'));

      await expect(auth.refresh(initial.refreshToken)).rejects.toMatchObject({
        code: ErrorCode.STAFF_AUDIT_WRITE_FAILED,
      });
      await expect(
        refreshTokens.countDocuments({
          id: sessionId,
          revokedAt: null,
          tokenHash: `test-hash:${initial.refreshToken}`,
        }),
      ).resolves.toBe(1);
    }, 15000);

    it('lets logout revoke a rotated session even when logout receives the prior token', async () => {
      await createStaff('employee-1', 'EMPLOYEE');
      const initial = await login('employee-1');
      const rotated = await auth.refresh(initial.refreshToken);
      const { sessionId } = await jwt.verifyAsync<{ sessionId: string }>(
        rotated.accessToken,
      );

      await expect(auth.logout(initial.refreshToken)).resolves.toEqual({
        success: true,
      });
      await expect(
        refreshTokens.countDocuments({
          id: sessionId,
          revokedAt: { $ne: null },
        }),
      ).resolves.toBe(1);
      await expect(
        auditLogs.findOne({ action: 'STAFF_SESSION_LOGOUT' }).lean().exec(),
      ).resolves.toMatchObject({
        actorUserId: 'employee-1',
        metadata: { sessionId },
        result: 'SUCCESS',
        targetId: 'employee-1',
      });
      await expect(auth.refresh(rotated.refreshToken)).rejects.toMatchObject({
        code: ErrorCode.AUTH_REFRESH_TOKEN_INVALID,
      });
    }, 15000);

    it('does not restore sessions after role or status changes and later reactivation', async () => {
      await createStaff('admin-1', 'ADMIN');
      await createStaff('employee-1', 'EMPLOYEE');
      const initial = await login('employee-1');
      const { sessionId } = await jwt.verifyAsync<{ sessionId: string }>(
        initial.accessToken,
      );

      await staffManagement.updateStatus('employee-1', 'DISABLED', 'admin-1');
      await staffManagement.updateStatus('employee-1', 'ACTIVE', 'admin-1');
      await expect(auth.refresh(initial.refreshToken)).rejects.toMatchObject({
        code: ErrorCode.AUTH_REFRESH_TOKEN_INVALID,
      });
      await expect(
        refreshTokens.countDocuments({
          id: sessionId,
          revokedAt: { $ne: null },
        }),
      ).resolves.toBe(1);

      const next = await login('employee-1');
      const { sessionId: nextSessionId } = await jwt.verifyAsync<{
        sessionId: string;
      }>(next.accessToken);
      await staffManagement.updateRole('employee-1', 'ADMIN', 'admin-1');
      await expect(auth.refresh(next.refreshToken)).rejects.toMatchObject({
        code: ErrorCode.AUTH_REFRESH_TOKEN_INVALID,
      });
      await expect(
        refreshTokens.countDocuments({
          id: nextSessionId,
          revokedAt: { $ne: null },
        }),
      ).resolves.toBe(1);
    }, 20000);

    it('serializes login with disable so reactivation cannot revive an in-flight login session', async () => {
      await createStaff('admin-1', 'ADMIN');
      await createStaff('employee-1', 'EMPLOYEE');

      const [loginResult, disableResult] = await Promise.allSettled([
        login('employee-1'),
        staffManagement.updateStatus('employee-1', 'DISABLED', 'admin-1'),
      ]);

      expect(disableResult.status).toBe('fulfilled');
      if (loginResult.status === 'fulfilled') {
        const { sessionId } = await jwt.verifyAsync<{ sessionId: string }>(
          loginResult.value.accessToken,
        );
        await expect(
          refreshTokens.countDocuments({ id: sessionId, revokedAt: null }),
        ).resolves.toBe(0);
      }

      await staffManagement.updateStatus('employee-1', 'ACTIVE', 'admin-1');
      await expect(
        refreshTokens.countDocuments({
          staffUserId: 'employee-1',
          revokedAt: null,
        }),
      ).resolves.toBe(0);
    }, 20000);
  },
);
