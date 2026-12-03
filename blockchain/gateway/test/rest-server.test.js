'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const test = require('node:test');
const { startServer, writes } = require('../src/rest-server');
const PLATFORM_TOKEN = 'test-platform-gateway-token-0123456789abcdef';
const AUDITOR_TOKEN = 'test-auditor-gateway-token-0123456789abcdef';

async function withServer(options, run) {
  const server = startServer({ port: 0, authToken: PLATFORM_TOKEN, ...options });
  await once(server, 'listening');
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`, address);
  } finally {
    server.close();
    await once(server, 'close');
  }
}

function jsonRequest(url, body, token = PLATFORM_TOKEN) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

test('starts on loopback and accepts the backend application-evidence write through the Platform identity', async () => {
  let submitted;
  await withServer({
    mspId: 'PlatformOrgMSP',
    submitFn: async (transaction, args) => {
      submitted = { transaction, args };
      return { transactionId: 'fabric-tx-id', blockNumber: '7', result: { ok: true } };
    },
  }, async (baseUrl) => {
    const response = await jsonRequest(`${baseUrl}/api/v1/loan/application-submitted`, {
      loanId: 'loan-1',
      borrowerRef: 'borrower-1',
      principalAmount: '2500000',
      currency: 'VND',
      termMonths: 12,
      applicationHash: 'a'.repeat(64),
      submittedAt: '2026-10-18T00:00:00.000Z',
    });

    const health = await fetch(`${baseUrl.replace('127.0.0.1', 'localhost')}/health`);
    assert.equal(health.status, 200);
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
      transactionId: 'fabric-tx-id',
      blockNumber: '7',
      result: { ok: true },
    });
    assert.equal(submitted.transaction, 'RecordLoanApplicationSubmitted');
    assert.deepEqual(submitted.args, [
      'loan-1', 'borrower-1', '2500000', 'VND', '12', 'a'.repeat(64),
      '2026-10-18T00:00:00.000Z',
    ]);
  });
});

test('keeps Platform and Auditor write routes separate', async () => {
  let submitCount = 0;
  await withServer({
    mspId: 'PlatformOrgMSP',
    submitFn: async () => { submitCount += 1; return {}; },
  }, async (baseUrl) => {
    const response = await jsonRequest(`${baseUrl}/api/v1/loan/approve`, {
      loanId: 'loan-1', approvalHash: 'a'.repeat(64),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'GATEWAY_ORG_NOT_AUTHORIZED' });
  });

  await withServer({
    mspId: 'AuditorOrgMSP',
    submitFn: async () => { submitCount += 1; return {}; },
  }, async (baseUrl) => {
    const response = await jsonRequest(`${baseUrl}/api/v1/loan/application-submitted`, {
      loanId: 'loan-1', borrowerRef: 'borrower-1', principalAmount: '2500000',
      currency: 'VND', termMonths: 12, applicationHash: 'a'.repeat(64),
      submittedAt: '2026-10-18T00:00:00.000Z',
    });
    assert.equal(response.status, 403);
  });

  assert.equal(submitCount, 0);
});

test('all current and legacy REST write routes enforce the configured identity while preserving the allowed route', async () => {
  const calls = { PlatformOrgMSP: [], AuditorOrgMSP: [] };
  await withServer({
    mspId: 'PlatformOrgMSP',
    submitFn: async (transaction) => {
      calls.PlatformOrgMSP.push(transaction);
      return { transactionId: 'local-test-id' };
    },
  }, async (platformUrl) => {
    await withServer({
      mspId: 'AuditorOrgMSP',
      submitFn: async (transaction) => {
        calls.AuditorOrgMSP.push(transaction);
        return { transactionId: 'local-test-id' };
      },
    }, async (auditorUrl) => {
      for (const [key, route] of Object.entries(writes)) {
        const [method, pathname] = key.split(' ');
        const allowedUrl = route.organization === 'PlatformOrgMSP' ? platformUrl : auditorUrl;
        const deniedUrl = route.organization === 'PlatformOrgMSP' ? auditorUrl : platformUrl;
        const body = Object.fromEntries(route.fields.map((field) => [field, 'synthetic-test-value']));
        const allowed = await fetch(`${allowedUrl}${pathname}`, {
          method,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${PLATFORM_TOKEN}` },
          body: JSON.stringify(body),
        });
        assert.equal(allowed.status, 201, key);

        const denied = await fetch(`${deniedUrl}${pathname}`, {
          method,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${PLATFORM_TOKEN}` },
          body: JSON.stringify(body),
        });
        assert.equal(denied.status, 403, key);
      }
    });
  });

  assert.equal(calls.PlatformOrgMSP.length + calls.AuditorOrgMSP.length, Object.keys(writes).length);
});

test('rejects missing, unexpected, and non-scalar request fields before submitting', async () => {
  let submitCount = 0;
  await withServer({
    mspId: 'PlatformOrgMSP',
    submitFn: async () => { submitCount += 1; return {}; },
  }, async (baseUrl) => {
    const endpoint = `${baseUrl}/api/v1/loan/application-submitted`;
    const base = {
      loanId: 'loan-1', borrowerRef: 'borrower-1', principalAmount: '2500000',
      currency: 'VND', termMonths: 12, applicationHash: 'a'.repeat(64),
      submittedAt: '2026-10-18T00:00:00.000Z',
    };

    const missing = { ...base };
    delete missing.applicationHash;
    assert.equal((await jsonRequest(endpoint, missing)).status, 400);
    assert.equal((await jsonRequest(endpoint, { ...base, unexpected: 'value' })).status, 400);
    assert.equal((await jsonRequest(endpoint, { ...base, borrowerRef: { nested: true } })).status, 400);
    assert.equal(submitCount, 0);
  });
});

test('keeps read routes available and returns only route data from the evaluator', async () => {
  let evaluated;
  await withServer({
    mspId: 'PlatformOrgMSP',
    evaluateFn: async (transaction, args) => {
      evaluated = { transaction, args };
      return { eventType: 'LOAN_APPLICATION_SUBMITTED' };
    },
  }, async (baseUrl) => {
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });

    const response = await fetch(`${baseUrl}/api/v1/loan/loan-1/application-submitted`, {
      headers: { authorization: `Bearer ${PLATFORM_TOKEN}` },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { eventType: 'LOAN_APPLICATION_SUBMITTED' });
    assert.deepEqual(evaluated, { transaction: 'GetLoanApplicationSubmitted', args: ['loan-1'] });
  });
});

test('queries workflow events by loan, actor and subject through the authenticated read API', async () => {
  const evaluated = [];
  await withServer({
    mspId: 'PlatformOrgMSP',
    evaluateFn: async (transaction, args) => {
      evaluated.push({ transaction, args });
      return [{ eventType: 'LOAN_APPLICATION_SUBMITTED' }];
    },
  }, async (baseUrl) => {
    const paths = [
      '/api/v1/workflow-events/LOAN/loan-1',
      `/api/v1/workflow-events/actor/${'b'.repeat(64)}`,
      `/api/v1/workflow-events/subject/${'c'.repeat(64)}`,
    ];
    for (const path of paths) {
      const response = await fetch(`${baseUrl}${path}`, {
        headers: { authorization: `Bearer ${PLATFORM_TOKEN}` },
      });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), [{ eventType: 'LOAN_APPLICATION_SUBMITTED' }]);
    }
  });
  assert.deepEqual(evaluated, [
    { transaction: 'GetWorkflowEvents', args: ['LOAN', 'loan-1'] },
    { transaction: 'GetWorkflowEventsByActor', args: ['b'.repeat(64)] },
    { transaction: 'GetWorkflowEventsBySubject', args: ['c'.repeat(64)] },
  ]);
});

test('does not return or log upstream error details', async () => {
  const oldError = console.error;
  const logs = [];
  console.error = (line) => logs.push(String(line));
  try {
    await withServer({
      mspId: 'PlatformOrgMSP',
      submitFn: async () => { throw new Error('private-key=do-not-log'); },
    }, async (baseUrl) => {
      const response = await jsonRequest(`${baseUrl}/api/v1/loan/application-submitted`, {
        loanId: 'loan-1', borrowerRef: 'borrower-1', principalAmount: '2500000',
        currency: 'VND', termMonths: 12, applicationHash: 'a'.repeat(64),
        submittedAt: '2026-10-18T00:00:00.000Z',
      });
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: 'GATEWAY_UPSTREAM_ERROR' });
    });
  } finally {
    console.error = oldError;
  }
  assert.equal(logs.length, 1);
  assert.doesNotMatch(logs[0], /private-key|loan-1|applicationHash/i);
  assert.equal(logs[0].includes(PLATFORM_TOKEN), false);
});

test('binds only to the loopback interface', async () => {
  await withServer({ mspId: 'PlatformOrgMSP' }, async (_baseUrl, address) => {
    assert.equal(address.address, '127.0.0.1');
  });
});

test('requires a valid bearer token before writes and sensitive reads', async () => {
  let submitCount = 0;
  let evaluateCount = 0;
  await withServer({
    mspId: 'PlatformOrgMSP',
    submitFn: async () => { submitCount += 1; return {}; },
    evaluateFn: async () => { evaluateCount += 1; return { evidence: true }; },
  }, async (baseUrl) => {
    const writePath = `${baseUrl}/api/v1/loan/application-submitted`;
    const evidencePath = `${baseUrl}/api/v1/loan/loan-1/application-submitted`;
    const missingWrite = await jsonRequest(writePath, {}, null);
    const invalidWrite = await jsonRequest(writePath, {}, 'invalid-token');
    const missingRead = await fetch(evidencePath);

    for (const response of [missingWrite, invalidWrite, missingRead]) {
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), { error: 'UNAUTHORIZED' });
      assert.equal(response.headers.get('www-authenticate'), 'Bearer realm="fabric-gateway"');
      assert.equal(response.headers.get('access-control-allow-origin'), null);
    }

    const validRead = await fetch(evidencePath, {
      headers: { authorization: `Bearer ${PLATFORM_TOKEN}` },
    });
    assert.equal(validRead.status, 200);
    assert.deepEqual(await validRead.json(), { evidence: true });
  });
  assert.equal(submitCount, 0);
  assert.equal(evaluateCount, 1);
});

test('fails closed when the Gateway auth token is missing or too short', async () => {
  await withServer({ authToken: null }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/rules`, {
      headers: { authorization: `Bearer ${PLATFORM_TOKEN}` },
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'GATEWAY_AUTH_NOT_CONFIGURED' });

    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);
  });

  await withServer({ authToken: 'too-short' }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/rules`, {
      headers: { authorization: `Bearer ${PLATFORM_TOKEN}` },
    });
    assert.equal(response.status, 503);
  });
});

test('uses separate service tokens for Platform and Auditor Gateway instances', async () => {
  await withServer({ mspId: 'PlatformOrgMSP', authToken: PLATFORM_TOKEN }, async (platformUrl) => {
    await withServer({ mspId: 'AuditorOrgMSP', authToken: AUDITOR_TOKEN }, async (auditorUrl) => {
      const platformToAuditor = await fetch(`${auditorUrl}/api/v1/rules`, {
        headers: { authorization: `Bearer ${PLATFORM_TOKEN}` },
      });
      const auditorToPlatform = await fetch(`${platformUrl}/api/v1/loan/loan-1/application-submitted`, {
        headers: { authorization: `Bearer ${AUDITOR_TOKEN}` },
      });
      assert.equal(platformToAuditor.status, 401);
      assert.equal(auditorToPlatform.status, 401);

      const platformOnAuditorWrite = await jsonRequest(`${auditorUrl}/api/v1/loan/application-submitted`, {}, AUDITOR_TOKEN);
      const auditorOnPlatformWrite = await jsonRequest(`${platformUrl}/api/v1/loan/approve`, {}, PLATFORM_TOKEN);
      assert.equal(platformOnAuditorWrite.status, 403);
      assert.equal(auditorOnPlatformWrite.status, 403);
    });
  });
});

test('does not log supplied credentials when authentication fails', async () => {
  const oldError = console.error;
  const logs = [];
  console.error = (line) => logs.push(String(line));
  try {
    await withServer({}, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/v1/rules`, {
        headers: { authorization: 'Bearer attacker-supplied-secret-value' },
      });
      assert.equal(response.status, 401);
    });
  } finally {
    console.error = oldError;
  }
  assert.deepEqual(logs, []);
});

test('forwards paginated workflow queries and rejects invalid pagination parameters', async () => {
  const evaluated = [];
  await withServer({
    mspId: 'PlatformOrgMSP',
    evaluateFn: async (transaction, txArgs) => {
      evaluated.push({ transaction, args: txArgs });
      return { items: [], nextBookmark: 'next-bm', pageSize: 25, hasMore: true, fetchedCount: 0 };
    },
  }, async (baseUrl) => {
    const okRes = await fetch(
      `${baseUrl}/api/v1/workflow-events/subject/${'c'.repeat(64)}?pageSize=25&bookmark=bm-1`,
      { headers: { authorization: `Bearer ${PLATFORM_TOKEN}` } },
    );
    assert.equal(okRes.status, 200);
    assert.equal((await okRes.json()).nextBookmark, 'next-bm');

    const loanRes = await fetch(
      `${baseUrl}/api/v1/workflow-events/LOAN/loan-9?pageSize=50`,
      { headers: { authorization: `Bearer ${PLATFORM_TOKEN}` } },
    );
    assert.equal(loanRes.status, 200);

    for (const badQuery of ['pageSize=0', 'pageSize=101', 'pageSize=abc', `bookmark=${'x'.repeat(513)}`]) {
      const badRes = await fetch(
        `${baseUrl}/api/v1/workflow-events/actor/${'b'.repeat(64)}?${badQuery}`,
        { headers: { authorization: `Bearer ${PLATFORM_TOKEN}` } },
      );
      assert.equal(badRes.status, 400);
      assert.deepEqual(await badRes.json(), { error: 'INVALID_PAGINATION' });
    }
  });

  assert.deepEqual(evaluated, [
    { transaction: 'GetWorkflowEventsBySubjectPaginated', args: ['c'.repeat(64), '25', 'bm-1'] },
    { transaction: 'GetWorkflowEventsPaginated', args: ['LOAN', 'loan-9', '50', ''] },
  ]);
});
