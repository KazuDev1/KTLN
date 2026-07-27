'use strict';

const crypto = require('crypto');

const loan = Object.freeze({
  loanId: process.env.LOAN_ID || 'LOAN-2026-000001',
  borrowerRef: 'BORROWER-HASH-001',
  principalAmount: '50000000',
  currency: 'VND',
  termMonths: 12,
  annualInterestRate: '12.5',
  purposeCode: 'PERSONAL_FINANCE',
  riskTier: 'B',
  creditScore: 720,
});

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}
function sha256(value) { return crypto.createHash('sha256').update(value, 'utf8').digest('hex'); }
function documentHash() { return sha256(stableStringify(loan)); }
function nowIso() { return new Date().toISOString(); }

module.exports = { loan, stableStringify, sha256, documentHash, nowIso };
