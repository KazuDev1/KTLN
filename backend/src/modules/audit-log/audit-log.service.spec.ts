import { Model } from 'mongoose';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { User } from '@modules/users/schemas/user.schema';
import { StaffUser } from '@modules/staff/schemas/staff-user.schema';
import { AuditLogService } from './audit-log.service';
import type { AuditLogQueryDto } from './audit-log-query.dto';

function query<T>(value: T) {
  return { exec: jest.fn().mockResolvedValue(value) };
}

function queryable<T extends object>(value: T): T {
  return value;
}

describe('AuditLogService', () => {
  const baseQuery: AuditLogQueryDto = {
    page: 1,
    limit: 20,
    sortBy: 'createdAt',
    sortOrder: 'desc',
  };

  function buildService() {
    const aggregate = jest.fn().mockReturnValue(
      query([
        {
          id: 'audit-1',
          action: 'LOAN_FUNDING_OPENED',
          actorUserId: 'staff-1',
          actorName: 'Staff Admin',
          actorEmail: 'admin@example.com',
          actorKind: 'STAFF',
          targetType: 'LOAN',
          targetId: 'loan-1',
          result: 'SUCCESS',
          correlationId: 'loan-1',
          metadata: { documentHash: 'abc' },
          createdAt: new Date('2026-08-22T00:00:00.000Z'),
        },
      ]),
    );
    const auditLogs = queryable({
      aggregate,
      countDocuments: jest.fn().mockReturnValue(query(1)),
      distinct: jest.fn().mockReturnValue(query(['staff-1'])),
    } as unknown as Model<AuditLog>);
    const service = new AuditLogService(
      auditLogs,
      {} as Model<User>,
      {} as Model<StaffUser>,
    );
    return { service, auditLogs, aggregate };
  }

  it('returns paginated audit entries with an actor-aware summary', async () => {
    const { service } = buildService();
    const result = await service.list(baseQuery);

    expect(result.total).toBe(1);
    expect(result.totalPages).toBe(1);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].action).toBe('LOAN_FUNDING_OPENED');
    expect(result.summary).toMatchObject({
      totalEvents: 1,
      successCount: 1,
      failureCount: 1,
      activeActors: 1,
    });
  });

  it('derives an inclusive date range and search pattern from the query', async () => {
    const { service, aggregate } = buildService();
    await service.list({
      ...baseQuery,
      search: 'loan-1',
      fromDate: '2026-08-01',
      toDate: '2026-08-31',
    });

    const calls = aggregate.mock.calls as unknown as unknown[][];
    const stages = calls[0][0] as Array<{
      $match: {
        $or?: unknown;
        createdAt?: { $gte?: Date; $lte?: Date };
      };
    }>;
    const match = stages[0].$match;
    expect(match.$or).toBeInstanceOf(Array);
    expect(match.createdAt?.$gte).toBeInstanceOf(Date);
    expect(match.createdAt?.$lte?.getUTCHours()).toBe(23);
  });

  it('caps the page size at one hundred rows', async () => {
    const { service, aggregate } = buildService();
    await service.list({ ...baseQuery, limit: 500 });
    const calls = aggregate.mock.calls as unknown as unknown[][];
    const stages = calls[0][0] as Array<{ $limit?: number }>;
    const limitStage = stages.find((stage) => stage.$limit !== undefined);
    expect(limitStage?.$limit).toBe(100);
  });
});
