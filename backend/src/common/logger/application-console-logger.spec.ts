import {
  requestId,
  safeLogEntry,
  assignRequestId,
} from './application-console-logger';
import express from 'express';
import request from 'supertest';

describe('operational logs', () => {
  it('drops provider payloads, credentials and identity data', () => {
    const secret = 'UNIT_TEST_SECRET';
    const records = [
      safeLogEntry(new Error(secret)),
      safeLogEntry({
        event: 'provider.error',
        status: 502,
        apiKey: secret,
        body: { token: secret },
      }),
      safeLogEntry(
        'Bearer UNIT_TEST_SECRET otp=123456 cccd=012345678901 api_key=UNIT_TEST_SECRET',
      ),
      safeLogEntry(
        'https://example.org?code=UNIT_TEST_SECRET&state=UNIT_TEST_SECRET',
      ),
    ];
    const output = JSON.stringify(records);
    expect(output).not.toMatch(/UNIT_TEST_SECRET|123456/);
    expect(output).toContain('provider.error');
  });

  it('isolates concurrent requests and does not reuse a supplied identifier', async () => {
    const app = express();
    app.use(assignRequestId);
    app.get('/', (_req, res) => {
      setImmediate(() => res.json(safeLogEntry({ event: 'test' })));
    });
    const responses = await Promise.all(
      [1, 2].map(() => request(app).get('/').set('X-Request-Id', 'supplied')),
    );
    for (const response of responses) {
      expect(response.headers['x-request-id']).not.toBe('supplied');
      expect(response.body).toEqual({
        event: 'test',
        correlationId: response.headers['x-request-id'],
      });
    }
    expect(responses[0].headers['x-request-id']).not.toEqual(
      responses[1].headers['x-request-id'],
    );
    expect(requestId()).toBeUndefined();
  });
});
