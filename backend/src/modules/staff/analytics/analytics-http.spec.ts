import { Test } from '@nestjs/testing';
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import request from 'supertest';
import { StaffAnalyticsController } from './staff-analytics.controller';
import { StaffAnalyticsService } from './staff-analytics.service';
import { JobMonitorService } from '@modules/job-monitor/job-monitor.service';
import { JwtAuthGuard } from '@common/guards/jwt-auth.guard';
import { PrincipalTypeGuard } from '@common/guards/principal-type.guard';
import { RolesGuard } from '@common/guards/roles.guard';
import { PermissionsGuard } from '@common/guards/permissions.guard';
import { Permission } from '@common/constants/permission.constant';
import { createConnection, Connection, Types } from 'mongoose';
import { config } from 'dotenv';
import { resolve } from 'path';
import type { Server } from 'http';
import type { AuthService } from '@modules/auth/auth.service';

config({ path: resolve(process.cwd(), '.env'), quiet: true });
const enabled =
  process.env.ANALYTICS_MONGO_TEST === '1' ? describe : describe.skip;
enabled(
  'Analytics HTTP + real isolated Mongo (fixture authentication, no workers)',
  () => {
    let app: INestApplication;
    let server: Server;
    let connection: Connection;
    const dbName = `analytics_test_${Date.now()}_${process.pid}`;
    beforeAll(async () => {
      if (!process.env.MONGODB_URI || !/^analytics_test_\d+_\d+$/.test(dbName))
        throw new Error('BLOCKED_BY_DATABASE_CONFIGURATION');
      connection = await createConnection(process.env.MONGODB_URI, {
        dbName,
        serverSelectionTimeoutMS: 5000,
      }).asPromise();
      await connection.db!.collection('payments').insertOne({
        id: 'http-repay',
        type: 'REPAYMENT',
        status: 'COMPLETED',
        completedAt: new Date('2026-10-01T08:00:00Z'),
        amount: Types.Decimal128.fromString('123.45'),
      });
      const module = await Test.createTestingModule({
        controllers: [StaffAnalyticsController],
        providers: [
          {
            provide: StaffAnalyticsService,
            useValue: new StaffAnalyticsService(connection),
          },
          {
            provide: JobMonitorService,
            useValue: new JobMonitorService(connection),
          },
        ],
      }).compile();
      app = module.createNestApplication();
      app.setGlobalPrefix('api');
      app.enableVersioning({ type: VersioningType.URI });
      app.useGlobalPipes(
        new ValidationPipe({
          transform: true,
          whitelist: true,
          forbidNonWhitelisted: true,
        }),
      );
      const reflector = new Reflector();
      const auth = {
        validateAccessToken: (token: string) =>
          Promise.resolve({
            sub: 'fixture',
            actorType: token === 'app-user' ? 'APP_USER' : 'STAFF',
            roles:
              token === 'app-user'
                ? ['BORROWER']
                : token === 'admin-staff'
                  ? ['ADMIN']
                  : ['EMPLOYEE'],
            permissions:
              token === 'no-permissions'
                ? []
                : token === 'system-staff'
                  ? [
                      Permission.FINANCIAL_DATA_READ,
                      Permission.SYSTEM_CONFIG_MANAGE,
                    ]
                  : [Permission.FINANCIAL_DATA_READ],
          }),
      };
      app.useGlobalGuards(
        new JwtAuthGuard(auth as unknown as AuthService, reflector),
        new PrincipalTypeGuard(reflector),
        new RolesGuard(reflector),
        new PermissionsGuard(reflector),
      );
      await app.init();
      server = app.getHttpServer() as Server;
    }, 15000);
    afterAll(async () => {
      await app?.close();
      await connection?.close();
    });
    const route = '/api/v1/staff/analytics';
    it('requires Bearer authentication', () =>
      request(server).get(`${route}/overview`).expect(401));
    it.each(['app-user', 'no-permissions'])('rejects %s', (token) =>
      request(server)
        .get(`${route}/overview`)
        .auth(token, { type: 'bearer' })
        .expect(403),
    );
    it('permits financial staff report read with exact decimals', async () => {
      const result = await request(server)
        .get(`${route}/reports/repayments?from=2026-10-01&to=2026-10-01`)
        .auth('financial-staff', { type: 'bearer' })
        .expect(200);
      expect(
        (result.body as { items: { amount: string }[] }).items[0].amount,
      ).toBe('123.45');
    });
    it('permits ADMIN and marks authoritative gross unavailable', async () => {
      const result = await request(server)
        .get(`${route}/overview?from=2026-10-01&to=2026-10-01`)
        .auth('admin-staff', { type: 'bearer' })
        .expect(200);
      const metrics = (
        result.body as {
          metrics: { id: string; status: string; value: string | null }[];
        }
      ).metrics;
      expect(metrics.find((row) => row.id === 'grossDisbursed')).toMatchObject({
        value: null,
        status: 'UNAVAILABLE',
      });
    });
    it('streams full CSV with source/period metadata and no private fields', async () => {
      const result = await request(server)
        .get(`${route}/reports/repayments/export?from=2026-10-01&to=2026-10-01`)
        .auth('financial-staff', { type: 'bearer' })
        .expect(200)
        .expect('Content-Type', /text\/csv/);
      expect(result.text).toContain('source=payments');
      expect(result.text).toContain('123.45');
      expect(result.text).not.toContain('providerSettlementEvidence');
    });
    it.each(['jobs', 'policies'])('restricts %s to system permission', (path) =>
      request(server)
        .get(`${route}/${path}`)
        .auth('financial-staff', { type: 'bearer' })
        .expect(403),
    );
    it('reads jobs without executing or inventing runs', async () => {
      const result = await request(server)
        .get(`${route}/jobs`)
        .auth('system-staff', { type: 'bearer' })
        .expect(200);
      expect(
        (result.body as { jobs: { status: string }[] }).jobs.every(
          (job) => job.status === 'NOT_OBSERVED',
        ),
      ).toBe(true);
      expect(
        await connection
          .db!.collection('job_execution_history')
          .countDocuments(),
      ).toBe(0);
    });
    it.each(['limit=101', 'page=0', 'from=bad', 'kind=unknown'])(
      'validates unsupported query %s',
      (query) =>
        request(server)
          .get(`${route}/overview?${query}`)
          .auth('financial-staff', { type: 'bearer' })
          .expect(400),
    );
    it('rejects unknown reports', () =>
      request(server)
        .get(`${route}/reports/unknown`)
        .auth('financial-staff', { type: 'bearer' })
        .expect(400));
  },
);
