import { randomUUID } from 'crypto';
import type { Model } from 'mongoose';
import type { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { createLogger } from '@common/logger';

const logger = createLogger('FinancialAction');

export async function runFinancialAction<T extends { status?: string }>(
  auditLogs: Model<AuditLog>,
  action: string,
  actorUserId: string,
  targetType: string,
  targetId: string,
  reason: string,
  operation: () => Promise<T>,
) {
  const correlationId = randomUUID();
  try {
    const result = await operation();
    await recordAction(auditLogs, {
      action,
      actorUserId,
      correlationId,
      reason,
      result: 'SUCCESS',
      resourceStatus: result?.status ?? null,
      targetId,
      targetType,
    });
    return result;
  } catch (error) {
    await recordAction(auditLogs, {
      action,
      actorUserId,
      correlationId,
      reason,
      result: 'FAILED',
      resourceStatus: null,
      targetId,
      targetType,
    });
    throw error;
  }
}

async function recordAction(
  auditLogs: Model<AuditLog>,
  input: {
    action: string;
    actorUserId: string;
    correlationId: string;
    reason: string;
    result: 'SUCCESS' | 'FAILED';
    resourceStatus: string | null;
    targetId: string;
    targetType: string;
  },
) {
  try {
    await auditLogs.create({
      action: input.action,
      actorUserId: input.actorUserId,
      correlationId: input.correlationId,
      metadata: {
        reason: input.reason,
        resourceStatus: input.resourceStatus,
      },
      result: input.result,
      targetId: input.targetId,
      targetType: input.targetType,
    });
  } catch {
    logger.error('Financial action audit delivery failed');
  }
}
