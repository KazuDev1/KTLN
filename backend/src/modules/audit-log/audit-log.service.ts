import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, type PipelineStage } from 'mongoose';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { User } from '@modules/users/schemas/user.schema';
import { StaffUser } from '@modules/staff/schemas/staff-user.schema';
import type { AuditLogQueryDto } from './audit-log-query.dto';

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export type AuditLogListItem = {
  id: string;
  action: string;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  actorKind: 'STAFF' | 'USER' | 'SYSTEM' | 'UNKNOWN';
  targetType: string;
  targetId: string;
  result: string;
  correlationId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
};

export type AuditLogListResult = {
  items: AuditLogListItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    totalEvents: number;
    successCount: number;
    failureCount: number;
    activeActors: number;
    todayCount: number;
  };
};

@Injectable()
export class AuditLogService {
  constructor(
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(StaffUser.name)
    private readonly staffUsers: Model<StaffUser>,
  ) {}

  async list(query: AuditLogQueryDto): Promise<AuditLogListResult> {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const match = this.buildMatch(query);
    const sortDirection = query.sortOrder === 'asc' ? 1 : -1;
    const sortBy = query.sortBy ?? 'createdAt';

    const pipeline: PipelineStage[] = [
      { $match: match },
      {
        $lookup: {
          from: 'users',
          localField: 'actorUserId',
          foreignField: 'id',
          as: 'actorUser',
        },
      },
      {
        $lookup: {
          from: 'staff_users',
          localField: 'actorUserId',
          foreignField: 'id',
          as: 'actorStaff',
        },
      },
      {
        $set: {
          actorUser: { $arrayElemAt: ['$actorUser', 0] },
          actorStaff: { $arrayElemAt: ['$actorStaff', 0] },
        },
      },
      {
        $set: {
          actorName: {
            $cond: [
              { $gt: ['$actorStaff', null] },
              '$actorStaff.fullName',
              {
                $cond: [
                  { $gt: ['$actorUser', null] },
                  '$actorUser.fullName',
                  null,
                ],
              },
            ],
          },
          actorEmail: {
            $cond: [
              { $gt: ['$actorStaff', null] },
              '$actorStaff.email',
              {
                $cond: [
                  { $gt: ['$actorUser', null] },
                  '$actorUser.email',
                  null,
                ],
              },
            ],
          },
          actorKind: {
            $cond: [
              { $gt: ['$actorStaff', null] },
              'STAFF',
              {
                $cond: [
                  { $gt: ['$actorUser', null] },
                  'USER',
                  {
                    $cond: [
                      { $eq: ['$actorUserId', null] },
                      'SYSTEM',
                      'UNKNOWN',
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
      {
        $project: {
          _id: 0,
          id: 1,
          action: 1,
          actorUserId: 1,
          actorName: 1,
          actorEmail: 1,
          actorKind: 1,
          targetType: 1,
          targetId: 1,
          result: 1,
          correlationId: 1,
          metadata: 1,
          createdAt: 1,
        },
      },
      { $sort: { [sortBy]: sortDirection } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
    ];

    const [items, totalResult, summary] = await Promise.all([
      this.auditLogs.aggregate<AuditLogListItem>(pipeline).exec(),
      this.auditLogs.countDocuments(match).exec(),
      this.summary(match),
    ]);

    const total = totalResult ?? 0;
    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      summary,
    };
  }

  private buildMatch(query: AuditLogQueryDto) {
    const match: Record<string, unknown> = {};
    if (query.action) match.action = new RegExp(escapeRegex(query.action), 'i');
    if (query.targetType)
      match.targetType = new RegExp(escapeRegex(query.targetType), 'i');
    if (query.result) match.result = query.result;
    if (query.fromDate || query.toDate) {
      const createdAt: Record<string, Date> = {};
      if (query.fromDate) createdAt.$gte = new Date(query.fromDate);
      if (query.toDate) {
        const to = new Date(query.toDate);
        // An inclusive day range must cover the whole final day.
        to.setUTCHours(23, 59, 59, 999);
        createdAt.$lte = to;
      }
      match.createdAt = createdAt;
    }
    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      match.$or = [
        { action: pattern },
        { targetId: pattern },
        { correlationId: pattern },
        { actorUserId: pattern },
      ];
    }
    return match;
  }

  private async summary(match: Record<string, unknown>) {
    const utcMidnight = new Date();
    utcMidnight.setUTCHours(0, 0, 0, 0);
    const [totalEvents, successCount, failureCount, activeActors, todayCount] =
      await Promise.all([
        this.auditLogs.countDocuments(match).exec(),
        this.auditLogs.countDocuments({ ...match, result: 'SUCCESS' }).exec(),
        this.auditLogs.countDocuments({ ...match, result: 'FAILED' }).exec(),
        this.auditLogs.distinct('actorUserId', match).exec(),
        this.auditLogs
          .countDocuments({ ...match, createdAt: { $gte: utcMidnight } })
          .exec(),
      ]);
    return {
      totalEvents,
      successCount,
      failureCount,
      activeActors: activeActors.length,
      todayCount,
    };
  }
}
