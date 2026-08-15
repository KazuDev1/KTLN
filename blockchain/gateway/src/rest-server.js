'use strict';

const http = require('http');
const { close, getContract } = require('./connect');

const PORT = Number(process.env.PORT || 8088);
const ENDORSERS = ['PlatformOrgMSP', 'AuditorOrgMSP'];

function response(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) reject(new Error('REQUEST_BODY_TOO_LARGE'));
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); } catch { reject(new Error('INVALID_JSON')); }
    });
    req.on('error', reject);
  });
}

function args(body, names) {
  return names.map((name) => {
    if (body[name] === undefined || body[name] === null) throw new Error(`MISSING_FIELD:${name}`);
    return String(body[name]);
  });
}

function decode(result) {
  const text = Buffer.from(result).toString('utf8');
  try { return JSON.parse(text); } catch { return text; }
}

async function evaluate(transactionName, transactionArgs) {
  const connection = await getContract();
  try { return decode(await connection.contract.evaluateTransaction(transactionName, ...transactionArgs)); }
  finally { await close(connection); }
}

async function submit(transactionName, transactionArgs) {
  const connection = await getContract();
  try {
    const proposal = connection.contract.newProposal(transactionName, {
      arguments: transactionArgs,
      endorsingOrganizations: ENDORSERS,
    });
    const endorsed = await proposal.endorse();
    const result = decode(endorsed.getResult());
    const commit = await endorsed.submit();
    const status = await commit.getStatus();
    if (!status.successful) throw new Error(`COMMIT_FAILED:${status.code}`);
    return { blockNumber: String(status.blockNumber), result, transactionId: proposal.getTransactionId() };
  } finally { await close(connection); }
}

const writes = {
  'POST /api/v1/borrower': ['RegisterBorrower', ['borrowerRef', 'kycStatus', 'creditScore', 'blacklisted', 'borrowingFrozen']],
  'POST /api/v1/rules': ['PutRuleConfig', ['maxLoanAmount', 'minInterestRate', 'maxInterestRate', 'lateDays', 'maxPenaltyAmount', 'requiredKycStatus']],
  'POST /api/v1/penalty-policies': ['PutPenaltyPolicy', ['policyId', 'penaltyType', 'fixedAmount', 'rateBps', 'creditScoreReduce', 'blacklist', 'freezeBorrowing', 'markLoanDefault', 'requiresLatePayment']],
  'POST /api/v1/penalty-policies/disable': ['DisablePenaltyPolicy', ['policyId']],
  'POST /api/v1/loan': ['CreateLoanV2', ['loanId', 'borrowerRef', 'lenderRef', 'principalAmount', 'currency', 'termMonths', 'annualInterestRate', 'purposeCode', 'riskTier', 'creditScore', 'documentHash', 'dueDate']],
  'POST /api/v1/loan/application-submitted': ['RecordLoanApplicationSubmitted', ['loanId', 'borrowerRef', 'principalAmount', 'currency', 'termMonths', 'applicationHash', 'submittedAt']],
  'POST /api/v1/loan/approve': ['ApproveLoan', ['loanId', 'approvalHash']],
  'POST /api/v1/loan/reject': ['RejectLoan', ['loanId', 'rejectionHash']],
  'POST /api/v1/loan/repay': ['RepayLoan', ['repaymentId', 'loanId', 'borrowerRef', 'amount', 'repaymentHash']],
  'POST /api/v1/transfer': ['Transfer', ['transferId', 'senderRef', 'receiverRef', 'amount', 'transferHash']],
  'POST /api/v1/audit': ['AuditTransaction', ['auditId', 'targetType', 'targetId', 'action', 'evidenceHash']],
  'POST /api/v1/penalties/apply': ['ApplyPenalty', ['penaltyId', 'loanId', 'policyId', 'reason']],
};

async function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const key = `${req.method} ${url.pathname}`;
  if (req.method === 'GET' && url.pathname === '/health') return response(res, 200, { status: 'ok' });
  if (writes[key]) {
    const [transactionName, fields] = writes[key];
    return response(res, 201, await submit(transactionName, args(await readBody(req), fields)));
  }
  if (req.method === 'GET' && url.pathname === '/api/v1/rules') return response(res, 200, await evaluate('GetRules', []));
  if (req.method === 'GET' && url.pathname === '/api/v1/penalties') return response(res, 200, await evaluate('GetPenalties', []));
  let match = url.pathname.match(/^\/api\/v1\/loan\/([^/]+)\/penalties$/);
  if (req.method === 'GET' && match) return response(res, 200, await evaluate('GetLoanPenalties', [decodeURIComponent(match[1])]));
  match = url.pathname.match(/^\/api\/v1\/loan\/([^/]+)\/application-submitted$/);
  if (req.method === 'GET' && match) return response(res, 200, await evaluate('GetLoanApplicationSubmitted', [decodeURIComponent(match[1])]));
  match = url.pathname.match(/^\/api\/v1\/borrower\/([^/]+)\/penalties$/);
  if (req.method === 'GET' && match) return response(res, 200, await evaluate('GetBorrowerPenalties', [decodeURIComponent(match[1])]));
  match = url.pathname.match(/^\/api\/v1\/penalty\/([^/]+)\/history$/);
  if (req.method === 'GET' && match) return response(res, 200, await evaluate('GetPenaltyHistory', [decodeURIComponent(match[1])]));
  return response(res, 404, { error: 'NOT_FOUND' });
}

http.createServer((req, res) => {
  route(req, res).catch((error) => {
    console.error(JSON.stringify({ error: error.message, method: req.method, path: req.url }));
    response(res, error.message.startsWith('MISSING_FIELD') || error.message === 'INVALID_JSON' ? 400 : 500, { error: error.message });
  });
}).listen(PORT, () => console.log(`Fabric REST gateway (${process.env.FABRIC_GATEWAY_ORG || 'PlatformOrgMSP'}) listening on :${PORT}`));
