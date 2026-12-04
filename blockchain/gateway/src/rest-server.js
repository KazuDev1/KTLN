'use strict';

const crypto = require('crypto');
const http = require('http');

const PORT = Number(process.env.PORT || 8088);
const HOST = '127.0.0.1';
const BODY_LIMIT_BYTES = 1_000_000;
const MAX_FIELD_LENGTH = 65_536;
const ORGANIZATIONS = ['PlatformOrgMSP', 'AuditorOrgMSP'];
const MIN_AUTH_TOKEN_BYTES = 32;

class GatewayRequestError extends Error {
  constructor(statusCode, code) {
    super(code);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function response(res, status, body, additionalHeaders = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...additionalHeaders,
  });
  res.end(JSON.stringify(body));
}

function configuredAuthToken(value) {
  if (
    typeof value !== 'string' ||
    value.length < MIN_AUTH_TOKEN_BYTES ||
    Buffer.byteLength(value, 'utf8') < MIN_AUTH_TOKEN_BYTES ||
    /\s/.test(value)
  ) {
    return null;
  }
  return value;
}

function hasValidBearerToken(header, expectedToken) {
  if (typeof header !== 'string') return false;
  const match = /^Bearer ([^\s]+)$/i.exec(header);
  if (!match) return false;
  const expectedDigest = crypto.createHash('sha256').update(expectedToken, 'utf8').digest();
  const presentedDigest = crypto.createHash('sha256').update(match[1], 'utf8').digest();
  return crypto.timingSafeEqual(presentedDigest, expectedDigest);
}

function readJsonBody(req) {
  const contentType = String(req.headers['content-type'] || '')
    .split(';', 1)[0]
    .trim()
    .toLowerCase();
  if (contentType !== 'application/json') {
    throw new GatewayRequestError(415, 'JSON_REQUIRED');
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let receivedBytes = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      if (tooLarge) return;
      receivedBytes += chunk.length;
      if (receivedBytes > BODY_LIMIT_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) return reject(new GatewayRequestError(413, 'REQUEST_BODY_TOO_LARGE'));
      if (chunks.length === 0) return reject(new GatewayRequestError(400, 'INVALID_JSON'));
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('INVALID_JSON_OBJECT');
        }
        resolve(parsed);
      } catch {
        reject(new GatewayRequestError(400, 'INVALID_JSON'));
      }
    });

    req.on('error', () => reject(new GatewayRequestError(400, 'INVALID_REQUEST')));
  });
}

function args(body, names) {
  const allowedFields = new Set(names);
  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    throw new GatewayRequestError(400, 'UNEXPECTED_FIELD');
  }

  return names.map((name) => {
    const value = body[name];
    if (value === undefined || value === null) {
      throw new GatewayRequestError(400, 'MISSING_FIELD');
    }
    if (
      !['string', 'number', 'boolean'].includes(typeof value) ||
      (typeof value === 'number' && !Number.isFinite(value))
    ) {
      throw new GatewayRequestError(400, 'INVALID_FIELD');
    }
    const serialized = String(value);
    if (serialized.trim().length === 0 || serialized.length > MAX_FIELD_LENGTH) {
      throw new GatewayRequestError(400, 'INVALID_FIELD');
    }
    return serialized;
  });
}

function decode(result) {
  const text = Buffer.from(result).toString('utf8');
  try { return JSON.parse(text); } catch { return text; }
}

async function evaluate(transactionName, transactionArgs) {
  const { getContract, close } = require('./connect');
  const connection = await getContract();
  try {
    return decode(await connection.contract.evaluateTransaction(transactionName, ...transactionArgs));
  } finally {
    await close(connection);
  }
}

async function submit(transactionName, transactionArgs) {
  const { getContract, close } = require('./connect');
  const connection = await getContract();
  try {
    const proposal = connection.contract.newProposal(transactionName, {
      arguments: transactionArgs,
      endorsingOrganizations: ORGANIZATIONS,
    });
    const endorsed = await proposal.endorse();
    const result = decode(endorsed.getResult());
    const commit = await endorsed.submit();
    const status = await commit.getStatus();
    if (!status.successful) throw new Error('COMMIT_FAILED');
    return { blockNumber: String(status.blockNumber), result, transactionId: proposal.getTransactionId() };
  } finally {
    await close(connection);
  }
}

// Route permissions match the configured Platform and Auditor Gateway identity.
// The bearer token authenticates the HTTP service caller independently.
const writes = Object.freeze({
  'POST /api/v1/borrower': { organization: 'AuditorOrgMSP', transaction: 'RegisterBorrower', fields: ['borrowerRef', 'kycStatus', 'creditScore', 'blacklisted', 'borrowingFrozen'] },
  'POST /api/v1/rules': { organization: 'AuditorOrgMSP', transaction: 'PutRuleConfig', fields: ['maxLoanAmount', 'minInterestRate', 'maxInterestRate', 'lateDays', 'maxPenaltyAmount', 'requiredKycStatus'] },
  'POST /api/v1/penalty-policies': { organization: 'AuditorOrgMSP', transaction: 'PutPenaltyPolicy', fields: ['policyId', 'penaltyType', 'fixedAmount', 'rateBps', 'creditScoreReduce', 'blacklist', 'freezeBorrowing', 'markLoanDefault', 'requiresLatePayment'] },
  'POST /api/v1/penalty-policies/disable': { organization: 'AuditorOrgMSP', transaction: 'DisablePenaltyPolicy', fields: ['policyId'] },
  'POST /api/v1/loan': { organization: 'PlatformOrgMSP', transaction: 'CreateLoanV2', fields: ['loanId', 'borrowerRef', 'lenderRef', 'principalAmount', 'currency', 'termMonths', 'annualInterestRate', 'purposeCode', 'riskTier', 'creditScore', 'documentHash', 'dueDate'] },
  'POST /api/v1/loan/application-submitted': { organization: 'PlatformOrgMSP', transaction: 'RecordLoanApplicationSubmitted', fields: ['loanId', 'borrowerRef', 'principalAmount', 'currency', 'termMonths', 'applicationHash', 'submittedAt'] },
  'POST /api/v1/workflow-events': { organization: 'PlatformOrgMSP', transaction: 'RecordWorkflowEvent', fields: ['eventId', 'aggregateType', 'aggregateId', 'eventType', 'actorRole', 'actorRef', 'detailsHash', 'detailsJson', 'occurredAt', 'subjectRef'] },
  'POST /api/v1/loan/approve': { organization: 'AuditorOrgMSP', transaction: 'ApproveLoan', fields: ['loanId', 'approvalHash'] },
  'POST /api/v1/loan/reject': { organization: 'AuditorOrgMSP', transaction: 'RejectLoan', fields: ['loanId', 'rejectionHash'] },
  'POST /api/v1/loan/repay': { organization: 'PlatformOrgMSP', transaction: 'RepayLoan', fields: ['repaymentId', 'loanId', 'borrowerRef', 'amount', 'repaymentHash'] },
  'POST /api/v1/transfer': { organization: 'PlatformOrgMSP', transaction: 'Transfer', fields: ['transferId', 'senderRef', 'receiverRef', 'amount', 'transferHash'] },
  'POST /api/v1/audit': { organization: 'AuditorOrgMSP', transaction: 'AuditTransaction', fields: ['auditId', 'targetType', 'targetId', 'action', 'evidenceHash'] },
  'POST /api/v1/penalties/apply': { organization: 'AuditorOrgMSP', transaction: 'ApplyPenalty', fields: ['penaltyId', 'loanId', 'policyId', 'reason'] },
});

function routeLabel(method, pathname) {
  const key = `${method} ${pathname}`;
  if (writes[key]) return pathname;
  if (/^\/api\/v1\/loan\/[^/]+\/application-submitted$/.test(pathname)) return '/api/v1/loan/{loanId}/application-submitted';
  if (/^\/api\/v1\/workflow-events\/actor\/[^/]+$/.test(pathname)) return '/api/v1/workflow-events/actor/{actorRef}';
  if (/^\/api\/v1\/workflow-events\/subject\/[^/]+$/.test(pathname)) return '/api/v1/workflow-events/subject/{subjectRef}';
  if (/^\/api\/v1\/workflow-events\/[^/]+\/[^/]+$/.test(pathname)) return '/api/v1/workflow-events/{aggregateType}/{aggregateId}';
  if (/^\/api\/v1\/loan\/[^/]+\/penalties$/.test(pathname)) return '/api/v1/loan/{loanId}/penalties';
  if (/^\/api\/v1\/borrower\/[^/]+\/penalties$/.test(pathname)) return '/api/v1/borrower/{borrowerRef}/penalties';
  if (/^\/api\/v1\/penalty\/[^/]+\/history$/.test(pathname)) return '/api/v1/penalty/{penaltyId}/history';
  return pathname;
}

function dynamicId(pathname, pattern) {
  const match = pathname.match(pattern);
  if (!match) return null;
  try {
    const id = decodeURIComponent(match[1]);
    if (!id || id.includes('/')) throw new Error('INVALID_ID');
    return id;
  } catch {
    throw new GatewayRequestError(400, 'INVALID_PATH');
  }
}

function parsePaginationQuery(url) {
  const hasPageSize = url.searchParams.has('pageSize');
  const hasBookmark = url.searchParams.has('bookmark');
  if (!hasPageSize && !hasBookmark) return null;

  const rawPageSize = hasPageSize ? String(url.searchParams.get('pageSize') || '').trim() : '25';
  if (!/^[1-9]\d*$/.test(rawPageSize)) {
    throw new GatewayRequestError(400, 'INVALID_PAGINATION');
  }
  const pageSize = Number(rawPageSize);
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new GatewayRequestError(400, 'INVALID_PAGINATION');
  }
  const bookmark = hasBookmark ? String(url.searchParams.get('bookmark') || '') : '';
  if (bookmark.length > 512 || /[\u0000-\u001f]/.test(bookmark)) {
    throw new GatewayRequestError(400, 'INVALID_PAGINATION');
  }
  return { pageSize, bookmark };
}

async function handleRequest(req, res, { mspId, authToken, evaluateFn, submitFn }) {
  let url;
  try {
    url = new URL(req.url, `http://${HOST}`);
  } catch {
    return response(res, 400, { error: 'INVALID_PATH' });
  }

  const key = `${req.method} ${url.pathname}`;
  if (req.method === 'GET' && url.pathname === '/health') {
    return response(res, 200, { status: 'ok' });
  }
  if (!authToken) {
    return response(res, 503, { error: 'GATEWAY_AUTH_NOT_CONFIGURED' });
  }
  if (!hasValidBearerToken(req.headers.authorization, authToken)) {
    return response(
      res,
      401,
      { error: 'UNAUTHORIZED' },
      { 'www-authenticate': 'Bearer realm="fabric-gateway"' },
    );
  }
  const write = writes[key];
  if (write) {
    if (write.organization !== mspId) {
      return response(res, 403, { error: 'GATEWAY_ORG_NOT_AUTHORIZED' });
    }
    const body = await readJsonBody(req);
    const transactionArgs = args(body, write.fields);
    return response(res, 201, await submitFn(write.transaction, transactionArgs));
  }
  if (req.method === 'GET' && url.pathname === '/api/v1/rules') {
    return response(res, 200, await evaluateFn('GetRules', []));
  }
  if (req.method === 'GET' && url.pathname === '/api/v1/penalties') {
    return response(res, 200, await evaluateFn('GetPenalties', []));
  }

  const loanEvidenceId = dynamicId(url.pathname, /^\/api\/v1\/loan\/([^/]+)\/application-submitted$/);
  if (req.method === 'GET' && loanEvidenceId !== null) {
    return response(res, 200, await evaluateFn('GetLoanApplicationSubmitted', [loanEvidenceId]));
  }
  const actorRef = dynamicId(url.pathname, /^\/api\/v1\/workflow-events\/actor\/([^/]+)$/);
  if (req.method === 'GET' && actorRef !== null) {
    const pagination = parsePaginationQuery(url);
    return response(
      res,
      200,
      pagination
        ? await evaluateFn('GetWorkflowEventsByActorPaginated', [actorRef, String(pagination.pageSize), pagination.bookmark])
        : await evaluateFn('GetWorkflowEventsByActor', [actorRef]),
    );
  }
  const subjectRef = dynamicId(url.pathname, /^\/api\/v1\/workflow-events\/subject\/([^/]+)$/);
  if (req.method === 'GET' && subjectRef !== null) {
    const pagination = parsePaginationQuery(url);
    return response(
      res,
      200,
      pagination
        ? await evaluateFn('GetWorkflowEventsBySubjectPaginated', [subjectRef, String(pagination.pageSize), pagination.bookmark])
        : await evaluateFn('GetWorkflowEventsBySubject', [subjectRef]),
    );
  }
  const workflowMatch = url.pathname.match(/^\/api\/v1\/workflow-events\/([^/]+)\/([^/]+)$/);
  if (req.method === 'GET' && workflowMatch) {
    const aggregateType = decodeURIComponent(workflowMatch[1]);
    const aggregateId = dynamicId(url.pathname, /^\/api\/v1\/workflow-events\/[^/]+\/([^/]+)$/);
    if (!['LOAN', 'INVESTMENT'].includes(aggregateType)) return response(res, 400, { error: 'INVALID_AGGREGATE_TYPE' });
    const pagination = parsePaginationQuery(url);
    return response(
      res,
      200,
      pagination
        ? await evaluateFn('GetWorkflowEventsPaginated', [aggregateType, aggregateId, String(pagination.pageSize), pagination.bookmark])
        : await evaluateFn('GetWorkflowEvents', [aggregateType, aggregateId]),
    );
  }
  const loanPenaltyId = dynamicId(url.pathname, /^\/api\/v1\/loan\/([^/]+)\/penalties$/);
  if (req.method === 'GET' && loanPenaltyId !== null) {
    return response(res, 200, await evaluateFn('GetLoanPenalties', [loanPenaltyId]));
  }
  const borrowerId = dynamicId(url.pathname, /^\/api\/v1\/borrower\/([^/]+)\/penalties$/);
  if (req.method === 'GET' && borrowerId !== null) {
    return response(res, 200, await evaluateFn('GetBorrowerPenalties', [borrowerId]));
  }
  const penaltyId = dynamicId(url.pathname, /^\/api\/v1\/penalty\/([^/]+)\/history$/);
  if (req.method === 'GET' && penaltyId !== null) {
    return response(res, 200, await evaluateFn('GetPenaltyHistory', [penaltyId]));
  }
  return response(res, 404, { error: 'NOT_FOUND' });
}

function createServer({
  mspId = process.env.FABRIC_GATEWAY_ORG || 'PlatformOrgMSP',
  authToken = process.env.GATEWAY_AUTH_TOKEN,
  evaluateFn = evaluate,
  submitFn = submit,
} = {}) {
  if (!ORGANIZATIONS.includes(mspId)) {
    throw new Error('FABRIC_GATEWAY_ORG must be PlatformOrgMSP or AuditorOrgMSP');
  }

  const serverAuthToken = configuredAuthToken(authToken);
  const server = http.createServer((req, res) => {
    handleRequest(req, res, { mspId, authToken: serverAuthToken, evaluateFn, submitFn }).catch((error) => {
      const knownError = error instanceof GatewayRequestError;
      const statusCode = knownError ? error.statusCode : 502;
      const code = knownError ? error.code : 'GATEWAY_UPSTREAM_ERROR';
      const pathname = (() => {
        try { return new URL(req.url, `http://${HOST}`).pathname; } catch { return '/invalid-path'; }
      })();
      console.error(JSON.stringify({
        event: 'fabric_gateway_request_failed',
        method: req.method,
        route: routeLabel(req.method, pathname),
        code,
      }));
      if (!res.headersSent) response(res, statusCode, { error: code });
      else res.destroy();
    });
  });

  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 40;
  return server;
}

function startServer(options = {}) {
  const server = createServer(options);
  const port = options.port ?? PORT;
  const mspId = options.mspId || process.env.FABRIC_GATEWAY_ORG || 'PlatformOrgMSP';
  server.listen(port, HOST, () => {
    console.log(JSON.stringify({
      event: 'fabric_rest_gateway_listening',
      host: HOST,
      port: server.address().port,
      organization: mspId,
    }));
  });
  return server;
}

if (require.main === module) startServer();

module.exports = { createServer, startServer, writes };
