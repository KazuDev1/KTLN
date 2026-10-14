import { BadRequestException } from '@nestjs/common';
import { createHash } from 'crypto';
import type { SupportStatus } from './expansion.dto';

const transitions: Record<SupportStatus, SupportStatus[]> = {
  OPEN: ['IN_REVIEW', 'WAITING_FOR_INFORMATION', 'REJECTED', 'CLOSED'],
  IN_REVIEW: ['WAITING_FOR_INFORMATION', 'RESOLVED', 'REJECTED', 'CLOSED'],
  WAITING_FOR_INFORMATION: ['IN_REVIEW', 'REJECTED', 'CLOSED'],
  RESOLVED: ['CLOSED'],
  REJECTED: ['CLOSED'],
  CLOSED: [],
};
export const allowedSupportStatuses = (status: SupportStatus) => [
  status,
  ...(transitions[status] ?? []),
];
export function assertTransition(
  from: SupportStatus,
  to?: SupportStatus,
  note?: string,
) {
  if (!to || from === to) return;
  if (!transitions[from]?.includes(to))
    throw new BadRequestException('INVALID_SUPPORT_TRANSITION');
  if (['RESOLVED', 'REJECTED', 'CLOSED'].includes(to) && !note?.trim())
    throw new BadRequestException('RESOLUTION_NOTE_REQUIRED');
}
export function fingerprint(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
export function maskContact(value: unknown) {
  if (typeof value !== 'string' || !value) return null;
  return value.includes('@')
    ? value.slice(0, 1) + '***@' + value.split('@')[1]
    : '***' + value.slice(-3);
}
export function driftClassification(
  local: unknown,
  core: unknown,
  available: boolean,
) {
  if (!available) return 'UNVERIFIED';
  if (core == null) return 'MISSING_CORE';
  if (local == null) return 'UNVERIFIED';
  if (typeof local !== 'string' || typeof core !== 'string')
    return 'UNVERIFIED';
  return local.toUpperCase() === core.toUpperCase()
    ? 'MATCH'
    : 'STATUS_MISMATCH';
}
