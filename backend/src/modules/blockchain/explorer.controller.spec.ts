import type { Server } from 'node:http';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import {
  INestApplication,
  UnauthorizedException,
  VersioningType,
} from '@nestjs/common';
import request from 'supertest';
import { createHash } from 'crypto';
import { ExplorerController } from './explorer.controller';
import { BlockchainService } from './blockchain.service';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { JwtAuthGuard } from '@common/guards/jwt-auth.guard';
import { PrincipalTypeGuard } from '@common/guards/principal-type.guard';
import { SecurityRateLimitGuard } from '@common/security/security-rate-limit.guard';
import { SecurityRateLimitService } from '@common/security/security-rate-limit.service';
import { AuthService } from '@modules/auth/auth.service';

describe('Blockchain Explorer read-only API', () => {
  let app: INestApplication;
  const tx = 'a'.repeat(64);
  const loan = {
    id: 'LN_OWN',
    borrowerId: 'owner',
    blockchainStatus: 'CONFIRMED',
    blockchainTxId: tx,
  };
  const ledger = {
    loanId: loan.id,
    borrowerRef: createHash('sha256').update('borrower:owner').digest('hex'),
    docType: 'loanApplicationEvidence',
    eventType: 'LOAN_APPLICATION_SUBMITTED',
    txId: tx,
    applicationHash: 'b'.repeat(64),
    recordedAt: '2026-10-20T10:00:00Z',
  };
  const blockchain = {
    explorerOverview: jest.fn(),
    getLoanApplicationEvidence: jest.fn(),
  };
  const rateLimits = { consume: jest.fn() };
  const loans = { findOne: jest.fn() };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ExplorerController],
      providers: [
        { provide: BlockchainService, useValue: blockchain },
        { provide: getModelToken(Loan.name), useValue: loans },
        { provide: SecurityRateLimitService, useValue: rateLimits },
        {
          provide: AuthService,
          useValue: {
            validateAccessToken: jest.fn((token: string) => {
              if (!['owner', 'other', 'staff'].includes(token))
                throw new UnauthorizedException();
              return Promise.resolve({
                sub: token,
                actorType: token === 'staff' ? 'STAFF' : 'APP_USER',
                roles: [],
              });
            }),
          },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: PrincipalTypeGuard },
        { provide: APP_GUARD, useClass: SecurityRateLimitGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    await app.init();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    rateLimits.consume.mockResolvedValue(true);
    blockchain.explorerOverview.mockResolvedValue({
      connection: 'DISABLED',
      transactionCount: null,
    });
    blockchain.getLoanApplicationEvidence.mockResolvedValue(ledger);
    loans.findOne.mockImplementation(
      (filter: { borrowerId: string; $or: Record<string, string>[] }) => ({
        select: () => ({
          lean: () => ({
            exec: () =>
              Promise.resolve(
                filter.borrowerId === 'owner' &&
                  filter.$or.some(
                    (q: Record<string, string>) =>
                      Object.values(q).includes(loan.id) ||
                      Object.values(q).includes(tx),
                  )
                  ? loan
                  : null,
              ),
          }),
        }),
      }),
    );
  });
  afterAll(async () => {
    await app.close();
  });
  const lookup = (q = loan.id, token = 'owner') =>
    request(app.getHttpServer() as Server)
      .get('/api/v1/blockchain-explorer/evidence')
      .query({ q })
      .set('Authorization', `Bearer ${token}`);
  it('opens the sanitized overview without authentication', async () => {
    const result = await request(app.getHttpServer() as Server)
      .get('/api/v1/blockchain-explorer/overview')
      .expect(200);
    expect(result.body).toEqual({
      connection: 'DISABLED',
      transactionCount: null,
    });
  });
  it('requires a customer token for evidence', async () => {
    await request(app.getHttpServer() as Server)
      .get('/api/v1/blockchain-explorer/evidence?q=LN_OWN')
      .expect(401);
    expect(loans.findOne).not.toHaveBeenCalled();
  });
  it('rejects staff tokens', async () => {
    await lookup(loan.id, 'staff').expect(403);
  });
  it('does not reveal other borrowers by loan or transaction ID', async () => {
    await lookup(loan.id, 'other').expect(404);
    await lookup(tx, 'other').expect(404);
    expect(blockchain.getLoanApplicationEvidence).not.toHaveBeenCalled();
  });
  it('returns the same not-found for an unknown ID', async () => {
    await lookup('unknown').expect(404);
  });
  it('rejects oversized and operator-like queries before querying Mongo', async () => {
    await lookup('x'.repeat(129)).expect(400);
    await lookup('$ne').expect(400);
    expect(loans.findOne).not.toHaveBeenCalled();
  });
  it('reads owned evidence by transaction ID and only exposes approved fields', async () => {
    const result = await lookup(tx).expect(200);
    expect(result.headers['cache-control']).toBe('no-store');
    expect((result.body as Record<string, unknown>).verification).toBe(
      'LEDGER_MATCH',
    );
    expect((result.body as Record<string, unknown>).applicationHash).toBe(
      ledger.applicationHash,
    );
    expect(
      (result.body as Record<string, unknown>).borrowerRef,
    ).toBeUndefined();
    expect(
      (result.body as Record<string, unknown>).principalAmount,
    ).toBeUndefined();
  });
  it('does not treat persisted confirmation as ledger verification during an outage', async () => {
    blockchain.getLoanApplicationEvidence.mockRejectedValue(
      new Error('internal secret diagnostic'),
    );
    const result = await lookup().expect(200);
    expect((result.body as Record<string, unknown>).verification).toBe(
      'UNAVAILABLE',
    );
    expect((result.body as Record<string, unknown>).storedStatus).toBe(
      'CONFIRMED',
    );
    expect(JSON.stringify(result.body)).not.toContain('internal secret');
  });
  it('rejects a ledger identity or transaction mismatch without exposing its hash', async () => {
    blockchain.getLoanApplicationEvidence.mockResolvedValue({
      ...ledger,
      borrowerRef: 'other',
    });
    const result = await lookup().expect(200);
    expect((result.body as Record<string, unknown>).verification).toBe(
      'MISMATCH',
    );
    expect((result.body as Record<string, unknown>).applicationHash).toBeNull();
  });
  it('distinguishes disabled integration from missing ledger evidence', async () => {
    blockchain.getLoanApplicationEvidence.mockResolvedValue(null);
    expect(
      ((await lookup()).body as Record<string, unknown>).verification,
    ).toBe('DISABLED');
    blockchain.explorerOverview.mockResolvedValue({
      connection: 'GATEWAY_REACHABLE',
    });
    expect(
      ((await lookup()).body as Record<string, unknown>).verification,
    ).toBe('LEDGER_NOT_FOUND');
  });
  it('enforces the rate limiter before reading the database', async () => {
    rateLimits.consume.mockResolvedValue(false);
    await lookup().expect(429);
    expect(loans.findOne).not.toHaveBeenCalled();
  });
});
