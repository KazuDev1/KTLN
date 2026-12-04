'use strict';

const crypto = require('crypto');

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

/**
 * Deterministic, recursive JSON serialization matching backend's canonicalSerialize
 * (sorted object keys, preserved array order, UTF-8 safe).
 */
function canonicalSerialize(value) {
  if (value === null) return 'null';
  if (typeof value === 'string' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError('Canonical serialization requires finite numbers');
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalSerialize).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalSerialize(value[key])}`)
      .join(',')}}`;
  }
  throw new TypeError(`Unsupported canonical value type: ${typeof value}`);
}

function sha256Canonical(value) {
  return crypto.createHash('sha256').update(canonicalSerialize(value), 'utf8').digest('hex');
}

function parsePagination(pageSize = DEFAULT_PAGE_SIZE, bookmark = '') {
  const rawSize = pageSize === undefined || pageSize === null || String(pageSize).trim() === ''
    ? String(DEFAULT_PAGE_SIZE)
    : String(pageSize).trim();
  if (!/^[1-9]\d*$/.test(rawSize)) {
    throw new Error(`pageSize must be an integer between 1 and ${MAX_PAGE_SIZE}`);
  }
  const parsedSize = Number(rawSize);
  if (!Number.isSafeInteger(parsedSize) || parsedSize < 1 || parsedSize > MAX_PAGE_SIZE) {
    throw new Error(`pageSize must be an integer between 1 and ${MAX_PAGE_SIZE}`);
  }
  const normalizedBookmark = bookmark === undefined || bookmark === null ? '' : String(bookmark);
  if (normalizedBookmark.length > 512 || /[\u0000-\u001f]/.test(normalizedBookmark)) {
    throw new Error('bookmark is invalid');
  }
  return { pageSize: parsedSize, bookmark: normalizedBookmark };
}

function requireValue(name, value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${name} must not be empty`);
  }
  return value.trim();
}

function requireBoolean(name, value) {
  const normalized = requireValue(name, value).toLowerCase();
  if (normalized !== 'true' && normalized !== 'false') {
    throw new Error(`${name} must be true or false`);
  }
  return normalized === 'true';
}

function requireInteger(name, value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const normalized = requireValue(name, value);
  if (!/^\d+$/.test(normalized)) throw new Error(`${name} must be an integer`);
  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be between ${min} and ${max}`);
  }
  return parsed;
}

function requirePositiveInteger(name, value) {
  const normalized = requireValue(name, value);
  if (!/^[1-9]\d*$/.test(normalized)) {
    throw new Error(`${name} must be a positive integer string`);
  }
  return normalized;
}

function requireHash(name, value) {
  const normalized = requireValue(name, value);
  if (!/^[a-fA-F0-9]{64}$/.test(normalized)) {
    throw new Error(`${name} must be a 64-character SHA-256 hexadecimal value`);
  }
  return normalized.toLowerCase();
}

function requireDecimal(name, value) {
  const normalized = requireValue(name, value);
  if (!/^(0|[1-9]\d*)(\.\d+)?$/.test(normalized)) {
    throw new Error(`${name} must be a non-negative decimal string`);
  }
  return normalized;
}

function decimalToScaled(name, value, precision = 6) {
  const normalized = requireDecimal(name, value);
  const [integerPart, fractionPart = ''] = normalized.split('.');
  if (fractionPart.length > precision) {
    throw new Error(`${name} supports at most ${precision} decimal places`);
  }
  return BigInt(integerPart) * (10n ** BigInt(precision))
    + BigInt((fractionPart + '0'.repeat(precision)).slice(0, precision));
}

function requireTimestamp(name, value) {
  const normalized = requireValue(name, value);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(normalized)
    || Number.isNaN(Date.parse(normalized))) {
    throw new Error(`${name} must be an ISO-8601 UTC timestamp`);
  }
  return normalized;
}

function transactionTimestamp(ctx) {
  const timestamp = ctx.stub.getTxTimestamp();
  const seconds = BigInt(timestamp.seconds?.toString?.() ?? timestamp.seconds ?? 0);
  const nanos = Number(timestamp.nanos ?? 0);
  return new Date(Number(seconds * 1000n) + Math.floor(nanos / 1_000_000)).toISOString();
}

function transactionDate(ctx) {
  return new Date(transactionTimestamp(ctx));
}

function getInvoker(ctx) {
  const identity = ctx.clientIdentity;
  return {
    id: identity?.getID ? identity.getID() : 'UNKNOWN',
    mspId: identity?.getMSPID ? identity.getMSPID() : 'UNKNOWN',
  };
}

function assertPlatform(ctx) {
  const { mspId } = getInvoker(ctx);
  if (mspId !== 'PlatformOrgMSP') {
    throw new Error('PLATFORM_PERMISSION_REQUIRED');
  }
}

function assertAuditor(ctx) {
  const { mspId } = getInvoker(ctx);
  if (mspId !== 'AuditorOrgMSP') {
    throw new Error('AUDITOR_PERMISSION_REQUIRED');
  }
}

function assertPlatformOrAuditor(ctx) {
  const { mspId } = getInvoker(ctx);
  if (mspId !== 'PlatformOrgMSP' && mspId !== 'AuditorOrgMSP') {
    throw new Error('CONSORTIUM_PERMISSION_REQUIRED');
  }
}

async function readJson(ctx, key) {
  const value = await ctx.stub.getState(key);
  return value && value.length > 0 ? JSON.parse(value.toString('utf8')) : null;
}

async function putJson(ctx, key, value) {
  await ctx.stub.putState(key, Buffer.from(JSON.stringify(value)));
}

async function listByRange(ctx, startKey, endKey) {
  const iterator = await ctx.stub.getStateByRange(startKey, endKey);
  const entries = [];
  try {
    for (let item = await iterator.next(); !item.done; item = await iterator.next()) {
      entries.push(JSON.parse(item.value.value.toString('utf8')));
    }
  } finally {
    await iterator.close();
  }
  return entries;
}

function emit(ctx, type, payload) {
  // Fabric stores one chaincode event per transaction. The payload can carry
  // all domain facts that occurred during this deterministic invocation.
  ctx.stub.setEvent(type, Buffer.from(JSON.stringify({
    ...payload,
    transactionId: ctx.stub.getTxID(),
    type,
  })));
}

module.exports = {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  assertAuditor,
  assertPlatform,
  assertPlatformOrAuditor,
  canonicalSerialize,
  decimalToScaled,
  emit,
  getInvoker,
  listByRange,
  parsePagination,
  putJson,
  readJson,
  requireBoolean,
  requireDecimal,
  requireHash,
  requireInteger,
  requirePositiveInteger,
  requireTimestamp,
  requireValue,
  sha256Canonical,
  transactionDate,
  transactionTimestamp,
};
