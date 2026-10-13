import 'reflect-metadata';
import express from 'express';
import { randomBytes } from 'crypto';
import { JwtService } from '@nestjs/jwt';
import { createConnection, Types } from 'mongoose';
import { plainToInstance } from 'class-transformer';
import { validateOrReject } from 'class-validator';
import { loadBackendEnvironment } from './lib/load-backend-env';
import { StaffAnalyticsService } from '../src/modules/staff/analytics/staff-analytics.service';
import { StaffAnalyticsController } from '../src/modules/staff/analytics/staff-analytics.controller';
import { AnalyticsQueryDto } from '../src/modules/staff/analytics/analytics-query.dto';
import { JobMonitorService } from '../src/modules/job-monitor/job-monitor.service';

/** Loopback-only UI fixture server. Never imports AppModule or starts business workers. */
async function main() {
  if (process.env.ANALYTICS_UI_TEST !== '1')
    throw new Error('TEST_MODE_REQUIRED');
  loadBackendEnvironment();
  if (!process.env.MONGODB_URI) throw new Error('TEST_DATABASE_UNAVAILABLE');
  const dbName = `analytics_ui_test_${Date.now()}_${process.pid}`;
  const connection = await createConnection(process.env.MONGODB_URI, {
    dbName,
    serverSelectionTimeoutMS: 5000,
  }).asPromise();
  const now = new Date();
  const decimal = Types.Decimal128.fromString;
  await connection.db!.collection('loans').insertMany([
    {
      id: 'ui-test-active',
      status: 'OVERDUE',
      repaymentStatus: 'DEFAULTED',
      overdueDays: 95,
      currency: 'VND',
      amount: decimal('10000000'),
      outstandingPrincipal: decimal('4000000'),
      createdAt: now,
      defaultedAt: new Date(now.getTime() - 9 * 86400000),
    },
    {
      id: 'ui-test-funding',
      status: 'FUNDING',
      currency: 'VND',
      amount: decimal('20000000'),
      fundedAmount: decimal('5000000'),
      reservedFundingAmount: decimal('0'),
      createdAt: now,
      fundingStartedAt: now,
      fundingExpiresAt: new Date(now.getTime() + 86400000),
    },
  ]);
  await connection.db!.collection('payments').insertOne({
    id: 'ui-test-payment',
    loanId: 'ui-test-active',
    type: 'REPAYMENT',
    status: 'COMPLETED',
    amount: decimal('1200000'),
    principalAmount: decimal('1000000'),
    interestAmount: decimal('200000'),
    feeAmount: decimal('0'),
    penaltyAmount: decimal('0'),
    completedAt: now,
    createdAt: now,
  });
  await connection.db!.collection('platform_fee_transactions').insertOne({
    id: 'ui-test-fee',
    loanId: 'ui-test-active',
    status: 'POSTED',
    grossPrincipal: decimal('10000000'),
    feeAmount: decimal('300000'),
    netDisbursement: decimal('9700000'),
    postedAt: now,
  });
  const analytics = new StaffAnalyticsService(connection);
  await connection
    .db!.collection('financial_movements')
    .insertOne({
      id: 'ui-test-disbursement',
      loanId: 'ui-test-active',
      currency: 'VND',
      type: 'BORROWER_DISBURSEMENT',
      status: 'COMPLETED',
      amount: decimal('9700000'),
      completedAt: now,
      createdAt: now,
    });
  const monitor = new JobMonitorService(connection);
  const controller = new StaffAnalyticsController(analytics, monitor);
  const jwt = new JwtService({ secret: randomBytes(32).toString('hex') });
  const user = {
    id: 'isolated-ui-test-staff',
    actorType: 'STAFF',
    fullName: 'Analytics UI Test',
    email: 'ui-test@example.invalid',
    roles: ['ADMIN'],
    permissions: ['FINANCIAL_DATA_READ', 'SYSTEM_CONFIG_MANAGE', 'USER_READ'],
    status: 'ACTIVE',
  };
  const session = () => ({
    accessToken: jwt.sign(
      { sub: user.id, actorType: 'STAFF' },
      { expiresIn: 3600 },
    ),
    expiresIn: 3600,
    user,
  });
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', 'http://localhost:3001');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization,Content-Type,X-P2P-CSRF',
    );
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });
  const envelope = (data: unknown) => ({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
  app.post('/api/v1/staff/auth/refresh', (_req, res) =>
    res.json(envelope(session())),
  );
  app.post('/api/v1/staff/auth/login', (_req, res) =>
    res.json(envelope(session())),
  );
  app.get('/api/v1/staff/auth/me', (_req, res) => res.json(envelope(user)));
  app.get('/api/v1/staff/analytics/*path', async (req, res) => {
    try {
      const token = req.headers.authorization?.split(' ')[1];
      if (!token) {
        res.sendStatus(401);
        return;
      }
      jwt.verify(token);
      const query = plainToInstance(AnalyticsQueryDto, req.query);
      await validateOrReject(query, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      const path = req.path.slice('/api/v1/staff/analytics/'.length);
      if (path === 'overview')
        res.json(envelope(await analytics.overview(query, true)));
      else if (path === 'queue')
        res.json(envelope(await analytics.queue(query)));
      else if (path === 'jobs') res.json(envelope(await monitor.read()));
      else if (path === 'policies')
        res.json(envelope(await analytics.policyHistory()));
      else if (/^reports\/[a-z]+\/export$/.test(path))
        await controller.export(path.split('/')[1], query, res);
      else if (/^reports\/[a-z]+$/.test(path))
        res.json(envelope(await analytics.report(path.split('/')[1], query)));
      else res.sendStatus(404);
    } catch {
      if (!res.headersSent)
        res.status(400).json({
          success: false,
          error: {
            code: 'UI_TEST_REQUEST_INVALID',
            message: 'Invalid isolated test request',
          },
        });
    }
  });
  const server = app.listen(3010, '127.0.0.1', () =>
    console.log(
      'ISOLATED_UI_TEST_READY http://127.0.0.1:3010; fixture authentication, real test Mongo; no workers',
    ),
  );
  const stop = () =>
    server.close(() => {
      void connection.close().finally(() => process.exit());
    });
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
void main().catch(() => {
  console.error('ISOLATED_UI_TEST_SETUP_FAILED; connection details withheld');
  process.exitCode = 1;
});
