import { Permission } from '@common/constants/permission.constant';
import { JwtAuthGuard } from '@common/guards/jwt-auth.guard';
import { PermissionsGuard } from '@common/guards/permissions.guard';
import { PrincipalTypeGuard } from '@common/guards/principal-type.guard';
import { RolesGuard } from '@common/guards/roles.guard';
import { createTestService } from '@common/service-test.fixture';
import {
  AuditLog,
  AuditLogSchema,
} from '@infra/database/schemas/audit/audit-log.schema';
import { AUTH_PROVIDERS } from '@modules/auth/auth.providers';
import { AuthService } from '@modules/auth/auth.service';
import {
  StaffRolePolicy,
  StaffRolePolicySchema,
} from '@modules/auth/schemas/staff-role-policy.schema';
import {
  ADMIN_PROTECTED_PERMISSIONS,
  StaffAuthorizationService,
} from '@modules/auth/staff-authorization.service';
import { EkycAdminController } from '@modules/ekyc/ekyc-admin.controller';
import { EkycService } from '@modules/ekyc/ekyc.service';
import { FundingLifecycleService } from '@modules/loan/funding-lifecycle.service';
import { LoanService } from '@modules/loan/loan.service';
import { StaffLoanController } from '@modules/loan/staff-loan.controller';
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import 'dotenv/config';
import type { Server } from 'http';
import { Connection, createConnection, Model } from 'mongoose';
import request from 'supertest';
import { staffPermissions } from './constants/staff.constants';
import {
  StaffRefreshToken,
  StaffRefreshTokenSchema,
} from './schemas/staff-refresh-token.schema';
import { StaffUser, StaffUserSchema } from './schemas/staff-user.schema';
import { StaffAuthService } from './staff-auth.service';
import { StaffDashboardController } from './staff-dashboard.controller';
import { StaffDashboardService } from './staff-dashboard.service';
import { StaffRolesController } from './staff-roles.controller';
import { StaffRolesService } from './staff-roles.service';
import { StaffUserController } from './staff-user.controller';
import { StaffUserService } from './staff-user.service';

const enabled =
  process.env.STAFF_RBAC_MONGO_TEST === '1' ? describe : describe.skip;

enabled(
  'Persisted staff RBAC: actual HTTP guards and isolated Mongo transactions',
  () => {
    let db: Connection;
    let policies: Model<StaffRolePolicy>;
    let users: Model<StaffUser>;
    let audit: Model<AuditLog>;
    let authorization: StaffAuthorizationService;
    let staffAuth: StaffAuthService;
    let app: INestApplication;
    let server: Server;
    let employeeToken: string;
    let adminToken: string;
    const create = jest.fn();
    const write = jest.fn().mockResolvedValue({ ok: true });
    const jwt = new JwtService({ secret: 'isolated-staff-rbac-test-secret' });
    const endpoint = '/api/v1/staff/roles';
    const databaseName = `staff_rbac_test_${Date.now()}_${process.pid}`;

    beforeAll(async () => {
      const uri = process.env.MONGODB_URI;
      if (
        !uri ||
        process.env.NODE_ENV === 'production' ||
        !['localhost', '127.0.0.1', '::1'].includes(new URL(uri).hostname) ||
        !/^staff_rbac_test_\d+_\d+$/.test(databaseName)
      )
        throw new Error('UNSAFE_TEST_DATABASE_CONFIGURATION');
      db = await createConnection(uri, {
        dbName: databaseName,
        serverSelectionTimeoutMS: 5000,
      }).asPromise();
      const topology = await db.db!.admin().command({ hello: 1 });
      if (!topology.setName || !topology.isWritablePrimary)
        throw new Error('TEST_REQUIRES_LOCAL_MONGO_REPLICA_SET');
      policies = db.model(StaffRolePolicy.name, StaffRolePolicySchema);
      users = db.model(StaffUser.name, StaffUserSchema);
      audit = db.model(AuditLog.name, AuditLogSchema);
      const refresh = db.model(StaffRefreshToken.name, StaffRefreshTokenSchema);
      await policies.createCollection();
      await Promise.all([users.init(), audit.init(), refresh.init()]);
      authorization = new StaffAuthorizationService(policies, audit);
      staffAuth = new StaffAuthService(
        jwt,
        users,
        refresh,
        audit,
        {
          hash: async (value) => `test-only:${value}`,
          compare: async (value, hash) => hash === `test-only:${value}`,
        },
        authorization,
      );
      await users.create([
        {
          id: 'rbac-admin',
          email: 'admin@rbac.invalid',
          fullName: 'Test Admin',
          role: 'ADMIN',
          status: 'ACTIVE',
          passwordHash: 'test-only:test-password',
        },
        {
          id: 'rbac-employee',
          email: 'employee@rbac.invalid',
          fullName: 'Test Employee',
          role: 'EMPLOYEE',
          status: 'ACTIVE',
          passwordHash: 'test-only:test-password',
        },
      ]);
      // Use the production token validation method with actual persisted staff/policies.
      const auth = await createTestService(
        AuthService,
        { StaffUser: users, StaffRefreshToken: refresh },
        [
          ...AUTH_PROVIDERS,
          { provide: JwtService, useValue: jwt },
          { provide: StaffAuthorizationService, useValue: authorization },
        ],
      );
      const module = await Test.createTestingModule({
        controllers: [
          StaffRolesController,
          StaffUserController,
          StaffDashboardController,
          EkycAdminController,
          StaffLoanController,
        ],
        providers: [
          { provide: getModelToken(AuditLog.name), useValue: audit },
          { provide: FundingLifecycleService, useValue: {} },
          {
            provide: EkycService,
            useValue: {
              adminList: () => [],
              startReview: write,
              revealCitizenId: write,
              decide: write,
            },
          },
          {
            provide: LoanService,
            useValue: {
              getReviewableLoans: () => [],
              approveLoan: write,
              rejectLoan: write,
            },
          },
          { provide: StaffAuthorizationService, useValue: authorization },
          {
            provide: StaffRolesService,
            useValue: new StaffRolesService(users, authorization),
          },
          { provide: StaffUserService, useValue: { create, list: () => [] } },
          {
            provide: StaffDashboardService,
            useValue: { getDashboardSummary: () => ({ available: true }) },
          },
        ],
      }).compile();
      app = module.createNestApplication({ logger: false });
      app.setGlobalPrefix('api');
      app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
      const reflector = new Reflector();
      app.useGlobalGuards(
        new JwtAuthGuard(auth, reflector),
        new PrincipalTypeGuard(reflector),
        new RolesGuard(reflector),
        new PermissionsGuard(reflector),
      );
      app.useGlobalPipes(
        new ValidationPipe({
          transform: true,
          whitelist: true,
          forbidNonWhitelisted: true,
        }),
      );
      await app.init();
      server = app.getHttpServer() as Server;
      adminToken = (
        await staffAuth.login('admin@rbac.invalid', 'test-password')
      ).accessToken;
      employeeToken = (
        await staffAuth.login('employee@rbac.invalid', 'test-password')
      ).accessToken;
    }, 25000);

    beforeEach(async () => {
      jest.restoreAllMocks();
      create.mockReset();
      write.mockClear();
      await policies.deleteMany({});
      await audit.deleteMany({});
    });
    afterAll(async () => {
      await app?.close();
      await db?.close();
    });
    const save = (
      permissions: string[],
      revision = 0,
      role = 'EMPLOYEE',
      token?: string,
    ) =>
      request(server)
        .put(`${endpoint}/${role}/permissions`)
        .auth(token ?? adminToken, { type: 'bearer' })
        .send({ permissions, revision });

    it('enforces separate review permissions on the same session after grants and revocation', async () => {
      const read = [Permission.USER_READ, Permission.FINANCIAL_DATA_READ];
      const ekyc = '/api/v1/admin/ekyc/reviews';
      const loans = '/api/v1/staff/loans';
      const post = (url: string, token = employeeToken) =>
        request(server)
          .post(url)
          .auth(token, { type: 'bearer' })
          .send(
            url.endsWith('/decision')
              ? { action: 'APPROVE', reason: 'Reviewed documents' }
              : url.endsWith('/reject')
                ? { reason: 'Incomplete documents' }
                : {},
          );
      const reveal = ekyc + '/profile/citizen-id';
      const decisions = [
        ekyc + '/profile/claim',
        ekyc + '/profile/decision',
        loans + '/loan/approve',
        loans + '/loan/reject',
      ];
      for (const path of [ekyc, loans + '/review'])
        await request(server)
          .get(path)
          .auth(employeeToken, { type: 'bearer' })
          .expect(200);
      for (const path of [reveal, ...decisions]) await post(path).expect(403);
      expect(write).not.toHaveBeenCalled();

      await save([...read, Permission.EKYC_CITIZEN_ID_READ]).expect(200);
      await post(reveal).expect(201);
      for (const path of decisions) await post(path).expect(403);
      await save(
        [...read, Permission.EKYC_DECIDE, Permission.LOAN_DECIDE],
        1,
      ).expect(200);
      await post(reveal).expect(403);
      for (const path of decisions) await post(path).expect(201);
      await post(loans + '/auto-approval-batch').expect(403);
      await save(read, 2).expect(200);
      for (const path of decisions) await post(path).expect(403);
      expect(write).toHaveBeenCalledTimes(5);
      for (const path of [reveal, ...decisions])
        await post(path, adminToken).expect(201);
      expect(write).toHaveBeenCalledTimes(10);
    });

    it('reads defaults without creating policies and saves/reloads real role permissions', async () => {
      const initial = await request(server)
        .get(endpoint)
        .auth(adminToken, { type: 'bearer' })
        .expect(200);
      expect(
        initial.body.roles.find(
          (role: { code: string }) => role.code === 'EMPLOYEE',
        ).permissions,
      ).toEqual(staffPermissions('EMPLOYEE'));
      expect(await policies.countDocuments()).toBe(0);
      const permissions = [
        Permission.USER_READ,
        Permission.SUPPORT_MANAGE,
        Permission.DISBURSEMENT_RETRY,
      ];
      await save(permissions).expect(200);
      const fresh = new StaffAuthorizationService(policies, audit);
      expect((await fresh.policy('EMPLOYEE')).permissions).toEqual(
        [...permissions].sort(),
      );
      const reloaded = await request(server)
        .get(endpoint)
        .auth(adminToken, { type: 'bearer' })
        .expect(200);
      expect(
        reloaded.body.roles.find(
          (role: { code: string }) => role.code === 'EMPLOYEE',
        ),
      ).toMatchObject({ revision: 1, permissions: [...permissions].sort() });
      expect(
        await audit.countDocuments({
          action: 'STAFF_ROLE_PERMISSIONS_UPDATED',
        }),
      ).toBe(1);
    });

    it('revokes API access for the same previously issued JWT and updates login/me', async () => {
      await request(server)
        .get('/api/v1/staff/dashboard/summary')
        .auth(employeeToken, { type: 'bearer' })
        .expect(200);
      await save([Permission.USER_READ]).expect(200);
      await request(server)
        .get('/api/v1/staff/dashboard/summary')
        .auth(employeeToken, { type: 'bearer' })
        .expect(403);
      expect((await staffAuth.me('rbac-employee')).permissions).toEqual([
        Permission.USER_READ,
      ]);
      expect(
        (await staffAuth.login('employee@rbac.invalid', 'test-password')).user
          .permissions,
      ).toEqual([Permission.USER_READ]);
    });

    it('rejects employee management, CREATE, unsupported DELETE and forged permission claims', async () => {
      await save([], 0, 'EMPLOYEE', employeeToken).expect(403);
      await request(server)
        .post('/api/v1/staff/users')
        .auth(employeeToken, { type: 'bearer' })
        .send({})
        .expect(403);
      expect(create).not.toHaveBeenCalled();
      await request(server)
        .delete('/api/v1/staff/users/rbac-admin')
        .auth(employeeToken, { type: 'bearer' })
        .expect(404);
      const forged = jwt.sign({
        actorType: 'STAFF',
        tokenType: 'staff_access',
        sub: 'rbac-employee',
        roles: ['ADMIN'],
        permissions: Object.values(Permission),
      });
      await save([], 0, 'EMPLOYEE', forged).expect(403);
    });

    it('validates role IDs, keys, revisions and protected admin rights', async () => {
      await save([], 0, 'BORROWER').expect(400);
      await save(['MADE_UP']).expect(400);
      await save([Permission.USER_READ, Permission.USER_READ]).expect(400);
      await save([], -1).expect(400);
      await save([], 0, 'ADMIN').expect(400);
      await save([Permission.USER_MANAGE]).expect(400);
      expect(await policies.countDocuments()).toBe(0);
    });

    it('prevents self-escalation beyond the current grantor authority', async () => {
      await policies.create({
        _id: 'ADMIN',
        revision: 1,
        permissions: ADMIN_PROTECTED_PERMISSIONS,
        updatedBy: 'test-fixture',
      });
      await save([Permission.USER_READ, Permission.INVESTMENT_REFUND]).expect(
        403,
      );
      await save(
        [...ADMIN_PROTECTED_PERMISSIONS, Permission.INVESTMENT_REFUND],
        1,
        'ADMIN',
      ).expect(403);
    });

    it('rejects a stale revision instead of overwriting another saved draft', async () => {
      await save([Permission.USER_READ]).expect(200);
      await save([Permission.SUPPORT_MANAGE]).expect(409);
      expect((await authorization.policy('EMPLOYEE')).permissions).toEqual([
        Permission.USER_READ,
      ]);
    });

    it('rolls back the permission write if the audit cannot be persisted', async () => {
      jest
        .spyOn(audit, 'create')
        .mockRejectedValueOnce(new Error('test audit failure'));
      await save([Permission.USER_READ]).expect(500);
      expect((await authorization.policy('EMPLOYEE')).revision).toBe(0);
      expect((await authorization.policy('EMPLOYEE')).permissions).toEqual(
        staffPermissions('EMPLOYEE'),
      );
    });
  },
);
