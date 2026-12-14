import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { createConnection, Types } from 'mongoose';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import request from 'supertest';
import { Role } from '@common/constants/role.constant';
import { Permission } from '@common/constants/permission.constant';
import {
  EkycProfile,
  EkycProfileSchema,
} from '@modules/ekyc/schemas/ekyc-profile.schema';
import { LoanService } from '@modules/loan/loan.service';
import { SystemSettingsService } from '@modules/system-settings/system-settings.service';
import { AiAssistantSettingsService } from '@modules/system-settings/ai-assistant-settings.service';
import { AiAssistantChatController } from './ai-copilot-chat.controller';
import { AiCopilotModule } from './ai-copilot.module';
import { AiCopilotToolsService } from './ai-copilot-tools.service';
import { CopilotInsightsService } from './ai-copilot-insights.service';
import { CopilotKnowledgeService } from './ai-copilot-knowledge.service';

const integration = process.env.COPILOT_MONGO_TEST === '1' ? it : it.skip;
integration(
  'isolated local Mongo: module wiring, eKYC selection, approved sources, reports and HTTP streaming',
  async () => {
    config({ quiet: true });
    const uri = process.env.MONGODB_URI ?? '';
    if (
      !/^mongodb:\/\/(?:[^@/]+@)?(localhost|127\.0\.0\.1)(?:[:/]|$)/.test(uri)
    )
      throw new Error('Local test database required');
    const dbName = 'copilot_test_' + randomUUID().replaceAll('-', '');
    const db = await createConnection(uri, {
      dbName,
      serverSelectionTimeoutMS: 4000,
      autoIndex: false,
    }).asPromise();
    let app: INestApplication | undefined;
    try {
      if (db.name !== dbName) throw new Error('Wrong test database');
      const profiles = db.model(EkycProfile.name, EkycProfileSchema);
      const providers = Reflect.getMetadata('providers', AiCopilotModule);
      const fixture = {
        id: 'test-staff',
        actorType: 'STAFF' as const,
        role: Role.EMPLOYEE,
        roles: [Role.EMPLOYEE],
        permissions: [
          Permission.USER_READ,
          Permission.FINANCIAL_DATA_READ,
          Permission.EKYC_DECIDE,
        ],
      };
      const module = await Test.createTestingModule({
        controllers: [AiAssistantChatController],
        providers: [
          ...providers,
          { provide: getConnectionToken(), useValue: db },
          { provide: getModelToken(EkycProfile.name), useValue: profiles },
          ...['User', 'Loan', 'Contract', 'AuditLog'].map((name) => ({
            provide: getModelToken(name),
            useValue: {},
          })),
          { provide: LoanService, useValue: {} },
          { provide: AiAssistantSettingsService, useValue: {} },
          { provide: SystemSettingsService, useValue: {} },
        ],
      }).compile();
      const service = module.get(AiCopilotToolsService);
      const insights = module.get(CopilotInsightsService);
      const knowledge = module.get(CopilotKnowledgeService);
      await db.collection('ekyc_profiles').insertMany(
        Array.from({ length: 40 }, (_, i) => ({
          id: 'fixture-' + i,
          userId: 'u' + i,
          version: 1,
          status: 'SUBMITTED',
          livenessResult: true,
          expiryDate: i === 39 ? null : new Date(Date.now() + 86400000),
          faceMatchScore: Types.Decimal128.fromString('95.3'),
          submittedAt: new Date(Date.now() - 86400000 + i * 1000),
        })),
      );
      const ctx = service.createExecutionContext(fixture);
      expect(
        await service.executeToolCall(ctx, {
          id: 'a',
          name: 'list_pending_ekyc',
          args: { onlyReady: true, limit: 20 },
        }),
      ).toMatchObject({ totalPending: 40, readyCount: 39, returnedCount: 20 });
      await service.executeToolCall(ctx, {
        id: 'b',
        name: 'propose_ekyc_decision',
        args: { mode: 'ready_batch', action: 'APPROVE' },
      });
      expect(ctx.pendingActions[0].targets.map((t) => t.id)).toEqual(
        ctx.cards.map((c) => c.id),
      );
      expect(ctx.cards[0].id).toBe('fixture-38');
      await db.collection('copilot_knowledge').insertMany(
        ['PUBLISHED', 'DRAFT'].map((status) => ({
          title: 'Fixture',
          section: 'Kiểm thử abcdef',
          version: status,
          excerpt: 'Ví dụ',
          status,
          permission: 'USER_READ',
          approvedAt: new Date(),
          approvedBy: 'test',
        })),
      );
      expect(
        await knowledge.search('abcdef', false, true, false),
      ).toMatchObject([{ version: 'PUBLISHED' }]);
      expect(await knowledge.search('abcdef', false, false, false)).toEqual([]);
      await db.collection('loans').insertOne({
        id: 'test',
        status: 'ACTIVE',
        actualDisbursementDate: new Date('2025-01-01'),
      });
      await db.collection('overdue_ledger').insertOne({
        loanId: 'test',
        asOfDate: new Date('2025-02-12'),
        overdueDays: 1,
      });
      const overdue = await insights.report(
        { kind: 'overdue', from: '2025-02-01', to: '2025-02-28' },
        true,
        false,
      );
      expect(overdue.rows[0].slice(1)).toEqual([1, 1, 100]);
      await db.collection('financial_movements').insertOne({
        type: 'BORROWER_DISBURSEMENT',
        amount: Types.Decimal128.fromString('12345'),
        currency: 'VND',
        completedAt: new Date('2025-02-05'),
        status: 'COMPLETED',
      });
      const disbursed = await insights.report(
        { kind: 'disbursement', from: '2025-02-01', to: '2025-02-28' },
        true,
        false,
      );
      expect(Number(disbursed.rows[0][1])).toBe(12345);
      app = module.createNestApplication();
      app.enableVersioning({ type: VersioningType.URI });
      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          transform: true,
          forbidNonWhitelisted: true,
        }),
      );
      app.use((req: { user: unknown }, _res: unknown, next: () => void) => {
        req.user = fixture;
        next();
      });
      await app.init();
      const res = await request(app.getHttpServer())
        .post('/v1/staff/ai-chat/stream')
        .send({
          messages: [{ role: 'user', text: 'test' }],
          quickReport: 'operations',
        })
        .expect(200);
      expect(res.headers['content-type']).toContain('application/x-ndjson');
      const events = res.text
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
      expect(events.at(-1).result.reports[0].rows.length).toBeGreaterThan(5);
      const actionToken = ctx.pendingActions[0].actionToken;
      await request(app.getHttpServer())
        .post('/v1/staff/ai-chat/actions/execute')
        .send({ actionToken })
        .expect(400);
      await request(app.getHttpServer())
        .post('/v1/staff/ai-chat/actions/cancel')
        .send({ actionToken })
        .expect(201);
      await expect(
        service.executeConfirmedAction(fixture, actionToken),
      ).rejects.toThrow();
    } finally {
      if (app) await app.close();
      if (db.name === dbName && /^copilot_test_[a-f0-9]{32}$/.test(dbName))
        await db.dropDatabase();
      await db.close();
    }
  },
  25000,
);
