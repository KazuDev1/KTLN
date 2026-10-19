import type { Server } from 'node:http';
import 'reflect-metadata';
import { createConnection, type Connection, Types } from 'mongoose';
import { config } from 'dotenv';
import { resolve } from 'path';
import { randomUUID } from 'crypto';
import { Test } from '@nestjs/testing';
import {
  ValidationPipe,
  VersioningType,
  type INestApplication,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { PrincipalTypeGuard } from '@common/guards/principal-type.guard';
import { RolesGuard } from '@common/guards/roles.guard';
import { PermissionsGuard } from '@common/guards/permissions.guard';
import { staffPermissions } from '../constants/staff.constants';
import { StaffAnalyticsService } from '../analytics/staff-analytics.service';
import type { FineractClientApi } from '@integrations/integration.types';
import { ExpansionController } from './expansion.controller';
import { ExpansionService } from './expansion.service';
import { CreateSupportDto, ExpansionQueryDto } from './expansion.dto';

const run =
  process.env.ADMIN_WORKSPACE_MONGO_TEST === '1' ? describe : describe.skip;
run(
  'Admin workspace isolated Mongo + HTTP guards (test principals, not real login)',
  () => {
    let connection: Connection;
    let app: INestApplication;
    let service: ExpansionService;
    const databaseName =
      'kltn_admin_workspace_test_' + randomUUID().replaceAll('-', '');
    const provider = {
      getLoan: jest.fn<Promise<unknown>, [string, { signal: AbortSignal }]>(),
      listLoanProducts: jest.fn(),
      listSavingsProducts: jest.fn(),
    };
    const configService = {
      get: (key: string, fallback?: unknown) =>
        ({
          'integrations.fineractProvider': 'fineract',
          'integrations.fineractAuthMode': 'basic',
        })[key] ?? fallback,
    };
    const dto = Object.assign(new CreateSupportDto(), {
      type: 'PAYMENT',
      subject: 'Payment review',
      description: 'Please verify reference',
      customerId: 'borrower-test',
      loanId: 'loan-test',
      requestKey: 'request-key-00000001',
    });
    const query = new ExpansionQueryDto();
    beforeAll(async () => {
      config({ path: resolve(process.cwd(), '.env'), quiet: true });
      if (!process.env.MONGODB_URI)
        throw new Error('MONGO_CONFIGURATION_REQUIRED');
      connection = await createConnection(process.env.MONGODB_URI, {
        dbName: databaseName,
        autoIndex: false,
        autoCreate: false,
        serverSelectionTimeoutMS: 5000,
      }).asPromise();
      // This unique test database is separate from dev and intentionally retained, never dropped.
      await connection.db!.collection('users').insertMany([
        {
          id: 'borrower-test',
          roles: ['BORROWER'],
          primaryRole: 'BORROWER',
          fullName: 'Test',
          phoneNumber: '0901234567',
          citizenId: 'must-not-leak',
        },
        { id: 'investor-test', roles: ['INVESTOR'], primaryRole: 'INVESTOR' },
      ]);
      await connection.db!.collection('staff_users').insertMany([
        { id: 'staff-active', role: 'EMPLOYEE', status: 'ACTIVE' },
        { id: 'staff-disabled', role: 'ADMIN', status: 'DISABLED' },
      ]);
      await connection.db!.collection('loans').insertOne({
        id: 'loan-test',
        borrowerId: 'borrower-test',
        amount: Types.Decimal128.fromString('100.01'),
        status: 'ACTIVE',
        fineractLoanId: '101',
        createdAt: new Date(),
      });
      await connection.db!.collection('investments').insertOne({
        id: 'position-test',
        loanId: 'loan-test',
        investorId: 'investor-test',
        currency: 'VND',
        status: 'ACTIVE',
        amount: Types.Decimal128.fromString('100.01'),
        transferOriginId: null,
      });
      await connection.db!.collection('contracts').insertOne({
        id: 'contract-test',
        userId: 'borrower-test',
        loanId: 'loan-test',
        status: 'SIGNED',
        identitySnapshot: { citizenId: 'must-not-leak' },
        documentObjectKey: 'private-secret',
        createdAt: new Date(),
      });
      const analytics = new StaffAnalyticsService(connection);
      service = new ExpansionService(
        connection,
        analytics,
        provider as unknown as FineractClientApi,
        configService as unknown as ConfigService,
      );
      const module = await Test.createTestingModule({
        controllers: [ExpansionController],
        providers: [{ provide: ExpansionService, useValue: service }],
      }).compile();
      app = module.createNestApplication();
      app.setGlobalPrefix('api');
      app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
      app.use(
        (
          req: { headers: Record<string, string>; user?: unknown },
          _res: unknown,
          next: () => void,
        ) => {
          const role = req.headers['x-test-role'];
          if (role)
            req.user = {
              id: 'staff-active',
              actorType: role === 'BORROWER' ? 'APP_USER' : 'STAFF',
              roles: [role],
              permissions:
                role === 'ADMIN' || role === 'EMPLOYEE'
                  ? staffPermissions(role)
                  : [],
            };
          next();
        },
      );
      const reflector = new Reflector();
      app.useGlobalGuards(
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
    }, 20000);
    afterAll(async () => {
      if (app) await app.close();
      if (connection) await connection.close();
    });
    const endpoint = '/api/v1/staff/workspace';
    it('rejects anonymous and app principals', async () => {
      await request(app.getHttpServer() as Server)
        .get(endpoint + '/support')
        .expect(403);
      await request(app.getHttpServer() as Server)
        .get(endpoint + '/support')
        .set('x-test-role', 'BORROWER')
        .expect(403);
    });
    it('permits employee support but rejects document/drift config access', async () => {
      await request(app.getHttpServer() as Server)
        .get(endpoint + '/support')
        .set('x-test-role', 'EMPLOYEE')
        .expect(200);
      await request(app.getHttpServer() as Server)
        .get(endpoint + '/documents')
        .set('x-test-role', 'EMPLOYEE')
        .expect(403);
      await request(app.getHttpServer() as Server)
        .get(endpoint + '/sync-drift')
        .set('x-test-role', 'EMPLOYEE')
        .expect(403);
    });
    it('rejects invalid pagination and injected mutation fields', async () => {
      await request(app.getHttpServer() as Server)
        .get(endpoint + '/support?limit=101')
        .set('x-test-role', 'ADMIN')
        .expect(400);
      await request(app.getHttpServer() as Server)
        .post(endpoint + '/support')
        .set('x-test-role', 'ADMIN')
        .send({ ...dto, refund: true })
        .expect(400);
    });
    it('creates once under concurrent idempotent retries', async () => {
      const results = await Promise.all([
        service.createSupport(dto, 'staff-active'),
        service.createSupport(dto, 'staff-active'),
      ]);
      expect(results[0].id).toBe(results[1].id);
      expect(
        await connection
          .db!.collection('admin_support_requests')
          .countDocuments(),
      ).toBe(1);
    });
    it('rejects same key with changed payload', async () =>
      expect(
        service.createSupport({ ...dto, subject: 'changed' }, 'staff-active'),
      ).rejects.toThrow('IDEMPOTENCY_PAYLOAD_CONFLICT'));
    it('supports investor ticket linked through an investment', async () => {
      const ticket = await service.createSupport(
        {
          ...dto,
          customerId: 'investor-test',
          requestKey: 'investor-key-000001',
        },
        'staff-active',
      );
      expect(ticket.customerKind).toBe('investor');
    });
    it('rejects invalid active-staff assignment', async () => {
      const ticket = await service.createSupport(dto, 'staff-active');
      await expect(
        service.updateSupport(
          String(ticket.id),
          { version: 1, assigneeId: 'staff-disabled' },
          'staff-active',
        ),
      ).rejects.toThrow('ASSIGNEE_NOT_ACTIVE_STAFF');
    });
    it('allows only one concurrent update and atomically appends audit evidence', async () => {
      const ticket = await service.createSupport(dto, 'staff-active');
      const results = await Promise.allSettled([
        service.updateSupport(
          String(ticket.id),
          { version: 1, status: 'IN_REVIEW', note: 'one' },
          'staff-active',
        ),
        service.updateSupport(
          String(ticket.id),
          { version: 1, status: 'IN_REVIEW', note: 'two' },
          'staff-active',
        ),
      ]);
      expect(
        results.filter((result) => result.status === 'fulfilled'),
      ).toHaveLength(1);
      const saved = await service.supportDetail(String(ticket.id));
      expect(saved.version).toBe(2);
      expect(saved.history).toHaveLength(2);
    });
    it('resolves support without changing financial collections', async () => {
      const before = JSON.stringify(
        await connection.db!.collection('loans').find().toArray(),
      );
      const ticket = await service.createSupport(dto, 'staff-active');
      await service.updateSupport(
        String(ticket.id),
        {
          version: 2,
          status: 'RESOLVED',
          note: 'Explained schedule; no financial action',
        },
        'staff-active',
      );
      expect(
        JSON.stringify(
          await connection.db!.collection('loans').find().toArray(),
        ),
      ).toBe(before);
      expect(await connection.db!.collection('payments').countDocuments()).toBe(
        0,
      );
    });
    it('retains historical audit entries and guards resolved transitions', async () => {
      const ticket = await service.createSupport(dto, 'staff-active');
      expect(ticket.history).toHaveLength(3);
      await expect(
        service.updateSupport(
          String(ticket.id),
          { version: 3, status: 'OPEN' },
          'staff-active',
        ),
      ).rejects.toThrow('INVALID_SUPPORT_TRANSITION');
    });
    it('persists and versions drafts without publishing effective requirements', async () => {
      const draft = {
        code: 'PROOF_TEST',
        name: 'Test proof',
        description: 'Draft only',
        productReference: '1',
        requirement: 'OPTIONAL',
        displayOrder: 1,
      };
      const created = await service.createDocument(draft, 'staff-active');
      const edited = await service.editDocument(
        created.id,
        { ...draft, version: 1, name: 'Updated proof' },
        'staff-active',
      );
      expect(edited.effective).toBe(false);
      await expect(
        service.editDocument(
          created.id,
          { ...draft, version: 1 },
          'staff-active',
        ),
      ).rejects.toThrow();
      const catalog = await service.documentCatalog(query);
      expect(catalog.runtimeStatus).toBe('UNAVAILABLE');
      expect(catalog.items[0]).not.toHaveProperty('history');
      expect(
        (await service.history('documents', created.id, query)).total,
      ).toBe(2);
    });
    it('fails closed on publish even for ADMIN', async () => {
      await request(app.getHttpServer() as Server)
        .post(endpoint + '/documents/example/publish')
        .set('x-test-role', 'ADMIN')
        .expect(503);
    });
    it('masks contacts and excludes contract private data on GET', async () => {
      const customer = await service.customer('borrower', 'borrower-test');
      expect(customer.phoneNumber).toBe('***567');
      expect(customer).not.toHaveProperty('citizenId');
      const result = await service.relations(
        'borrower',
        'borrower-test',
        'contracts',
        query,
        true,
      );
      expect(JSON.stringify(result)).not.toContain('private-secret');
      expect(JSON.stringify(result)).not.toContain('must-not-leak');
    });
    it('does not mutate stored loan on relationship reads', async () => {
      const before = JSON.stringify(
        await connection.db!.collection('loans').find().toArray(),
      );
      await service.loanRelations('loan-test', 'payments', query, true);
      await service.relations(
        'borrower',
        'borrower-test',
        'loans',
        query,
        true,
      );
      expect(
        JSON.stringify(
          await connection.db!.collection('loans').find().toArray(),
        ),
      ).toBe(before);
    });
    it('represents provider failure as UNAVAILABLE and never amount/status mismatch', async () => {
      provider.getLoan.mockRejectedValueOnce(new Error('offline'));
      const result = await service.drift(query);
      expect(result.status).toBe('UNAVAILABLE');
      expect(result.items[0].mismatch).toBe('UNVERIFIED');
      expect(result.items[0].lastObserved).toBeNull();
    });
    it('observes missing provider record without auto-sync', async () => {
      provider.getLoan.mockResolvedValueOnce(null);
      const result = await service.drift(query);
      expect(result.items[0].mismatch).toBe('MISSING_CORE');
      expect(result.items[0].lastObserved).not.toBeNull();
    });
    it('does not invent mapping between local and core status vocabularies', async () => {
      provider.getLoan.mockResolvedValueOnce({
        id: 101,
        status: { code: 'loanStatusType.active' },
      });
      const result = await service.drift(query);
      expect(result.items[0].mismatch).toBe('UNVERIFIED');
    });
    it('uses passed cancellation signal for provider reads', () =>
      expect(provider.getLoan.mock.calls[0][1].signal).toBeInstanceOf(
        AbortSignal,
      ));
    it('notification acknowledgement is idempotent, per staff and does not resolve issue', async () => {
      const notices = await service.notifications('staff-active', query);
      const issue = notices.items.find(
        (item) => item.title === 'SUPPORT_REQUEST',
      );
      expect(issue).toBeDefined();
      await service.markRead('staff-active', issue!.id);
      await service.markRead('staff-active', issue!.id);
      expect(
        await connection
          .db!.collection('admin_notification_reads')
          .countDocuments(),
      ).toBe(1);
      expect(
        (await service.notifications('another-staff', query)).items.find(
          (item) => item.id === issue!.id,
        )?.readAt,
      ).toBeNull();
    });
    it('rejects acknowledging an inactive issue', async () =>
      expect(service.markRead('staff-active', 'not-active')).rejects.toThrow(
        'ISSUE_NO_LONGER_ACTIVE',
      ));
    it('does not claim blockchain verification from references', async () =>
      expect((await service.blockchain(query)).verificationStatus).toBe(
        'UNVERIFIED',
      ));
    it('keeps legacy repayment, explicit interest and compensation distinct; removes reversed retries', async () => {
      const decimal = (value: string) => Types.Decimal128.fromString(value);
      const base = {
        userId: 'summary-borrower',
        loanId: 'summary-loan',
        type: 'REPAYMENT',
        status: 'COMPLETED',
        completedAt: new Date(),
        amount: decimal('104.25'),
        principalAmount: decimal('100.25'),
        interestAmount: decimal('0'),
        earlySettlementFeeAmount: decimal('4'),
      };
      await connection.db!.collection('payments').insertMany([
        {
          ...base,
          id: 'legacy-repayment',
          fineractRepaymentTransactionId: 'tx-legacy',
        },
        {
          ...base,
          id: 'same-retry',
          fineractRepaymentTransactionId: 'tx-legacy',
        },
        {
          ...base,
          id: 'reversed-original',
          fineractRepaymentTransactionId: 'tx-reversed',
        },
        {
          ...base,
          id: 'reversed-evidence',
          fineractRepaymentTransactionId: 'tx-reversed',
          status: 'REVERSED',
        },
        {
          ...base,
          id: 'foreign-currency',
          currency: 'USD',
          fineractRepaymentTransactionId: 'tx-usd',
        },
      ]);
      const analytics = new StaffAnalyticsService(connection);
      const summary = await analytics.customerFinancialSummary(
        'summary-borrower',
        'borrower',
      );
      expect(summary.metrics.find((m) => m.id === 'amount')?.value).toBe(
        '104.25',
      );
      expect(
        summary.metrics.find((m) => m.id === 'principalAmount')?.value,
      ).toBe('100.25');
      expect(
        summary.metrics.find((m) => m.id === 'interestAmount')?.value,
      ).toBe('0');
      expect(
        summary.metrics.find((m) => m.id === 'earlySettlementFeeAmount')?.value,
      ).toBe('4');
      expect(summary.balance).toBeNull();
    });
    it('makes conflicting financial events unavailable rather than choosing a retry amount', async () => {
      const base = {
        userId: 'conflict-user',
        type: 'REPAYMENT',
        status: 'COMPLETED',
        fineractRepaymentTransactionId: 'conflict-ref',
        completedAt: new Date(),
        principalAmount: 10,
        interestAmount: 0,
        earlySettlementFeeAmount: 0,
      };
      await connection.db!.collection('payments').insertMany([
        { ...base, id: 'conflict-a', amount: 10 },
        { ...base, id: 'conflict-b', amount: 11 },
      ]);
      const summary = await new StaffAnalyticsService(
        connection,
      ).customerFinancialSummary('conflict-user', 'borrower');
      expect(summary.metrics.find((m) => m.id === 'amount')).toMatchObject({
        value: null,
        status: 'UNAVAILABLE',
      });
    });
    it('counts committed primary positions, excluding secondary positions and cancelled reservations', async () => {
      const base = {
        investorId: 'summary-investor',
        loanId: 'summary-loan',
        currency: 'VND',
        amount: Types.Decimal128.fromString('125.50'),
        transferOriginId: null,
      };
      await connection.db!.collection('investments').insertMany([
        { ...base, id: 'primary-confirmed', status: 'CONFIRMED' },
        { ...base, id: 'primary-active', status: 'ACTIVE' },
        {
          ...base,
          id: 'secondary-active',
          status: 'ACTIVE',
          transferOriginId: 'primary-active',
        },
        { ...base, id: 'cancelled-position', status: 'CANCELLED' },
      ]);
      const summary = await new StaffAnalyticsService(
        connection,
      ).customerFinancialSummary('summary-investor', 'investor');
      expect(
        summary.metrics.find((m) => m.id === 'primaryInvestment')?.value,
      ).toBe('251.00');
    });
    it('returns whitelisted product configuration and observed time without inventing a snapshot version', async () => {
      provider.listLoanProducts.mockResolvedValueOnce([
        {
          id: 101,
          name: 'Test loan',
          currency: { code: 'VND' },
          minPrincipal: 100,
          maxPrincipal: 1000,
          numberOfRepayments: 12,
          secret: 'must-not-leak',
        },
      ]);
      const product = await service.product('loan-products', '101');
      expect(JSON.stringify(product)).not.toContain('must-not-leak');
      expect(product).toMatchObject({
        configVersion: null,
        lastSyncedAt: null,
      });
    });
    it('fails closed when Mongo connection is unavailable', async () => {
      const unavailable = new ExpansionService(
        { db: undefined } as Connection,
        {} as StaffAnalyticsService,
        provider as unknown as FineractClientApi,
        configService as unknown as ConfigService,
      );
      await expect(unavailable.support(query)).rejects.toThrow(
        'ADMIN_DATABASE_UNAVAILABLE',
      );
    });
    it('rejects no-op updates without creating new notification evidence', async () => {
      const ticket = await service.createSupport(
        { ...dto, requestKey: 'no-op-request-key-0001' },
        'staff-active',
      );
      await expect(
        service.updateSupport(
          String(ticket.id),
          { version: 1, status: 'OPEN', assigneeId: '' },
          'staff-active',
        ),
      ).rejects.toThrow('EMPTY_SUPPORT_UPDATE');
      expect((await service.supportDetail(String(ticket.id))).version).toBe(1);
    });
  },
);
