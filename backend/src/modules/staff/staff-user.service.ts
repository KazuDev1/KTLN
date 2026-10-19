import { Injectable, Inject } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AuditLog } from '@infra/database/schemas/database.schemas';
import {
  CreateStaffUserDto,
  StaffListQueryDto,
} from './dto/staff-management.dto';
import type { StaffRole, StaffStatus } from './constants/staff.constants';
import { StaffUser } from './schemas/staff-user.schema';
import { StaffRefreshToken } from './schemas/staff-refresh-token.schema';
import { createLogger } from '@common/logger';

interface StaffAuditEntry {
  action: string;
  actorUserId: string;
  metadata: Record<string, unknown>;
  result: 'NOOP' | 'SUCCESS';
  targetId: string;
}

@Injectable()
export class StaffUserService {
  private readonly logger = createLogger(StaffUserService.name);

  constructor(
    @InjectModel(StaffUser.name) private readonly staffUsers: Model<StaffUser>,
    @InjectModel(StaffRefreshToken.name)
    private readonly refreshTokens: Model<StaffRefreshToken>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
  ) {}

  async list(query: StaffListQueryDto) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const filter: Record<string, unknown> = {};
    if (query.search?.trim()) {
      const escaped = query.search
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { email: { $regex: escaped, $options: 'i' } },
        { fullName: { $regex: escaped, $options: 'i' } },
      ];
    }
    const records = await this.staffUsers
      .find(filter)
      .select('id email fullName role status lastLoginAt createdAt updatedAt')
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean()
      .exec();
    const total = await this.staffUsers.countDocuments(filter).exec();
    return {
      items: records,
      limit,
      page,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  async create(input: CreateStaffUserDto, actorStaffId: string) {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await this.passwordHasher.hash(input.initialPassword);
    const staff = await this.withAuditedTransaction(async (session) => {
      const existing = await this.staffUsers
        .exists({ email })
        .session(session)
        .exec();
      if (existing) throw new AppException(ErrorCode.DUPLICATE_RESOURCE);

      const [created] = await this.staffUsers.create(
        [
          {
            email,
            fullName: input.fullName.trim(),
            passwordHash,
            role: input.role,
            status: 'ACTIVE',
          },
        ],
        { session },
      );
      return {
        audit: {
          action: 'STAFF_USER_CREATED',
          actorUserId: actorStaffId,
          metadata: {
            after: { role: created.role, status: created.status },
            before: null,
          },
          result: 'SUCCESS',
          targetId: created.id,
        },
        result: created,
      };
    }, 'staff account creation');
    return this.safeStaff(staff);
  }

  async updateRole(staffUserId: string, role: StaffRole, actorStaffId: string) {
    try {
      const staff = await this.withAuditedTransaction(async (session) => {
        const current = await this.staffUsers
          .findOne({ id: staffUserId })
          .session(session)
          .exec();
        if (!current) throw new AppException(ErrorCode.USER_NOT_FOUND);

        if (
          staffUserId === actorStaffId &&
          current.role === 'ADMIN' &&
          role !== 'ADMIN'
        ) {
          throw new AppException(ErrorCode.STAFF_ADMIN_SELF_DEMOTION_FORBIDDEN);
        }

        if (current.role === role) {
          return {
            audit: {
              action: 'STAFF_USER_ROLE_UPDATED',
              actorUserId: actorStaffId,
              metadata: {
                after: { role: current.role, status: current.status },
                before: { role: current.role, status: current.status },
              },
              result: 'NOOP',
              targetId: current.id,
            },
            result: current,
          };
        }

        if (
          role !== 'ADMIN' &&
          current.role === 'ADMIN' &&
          current.status === 'ACTIVE'
        ) {
          await this.lockActiveAdminSurvivor(staffUserId, session);
        }

        const updated = await this.staffUsers
          .findOneAndUpdate(
            {
              id: staffUserId,
              role: current.role,
              status: current.status,
            },
            { $set: { role } },
            { returnDocument: 'after', session },
          )
          .exec();
        if (!updated) {
          throw new AppException(ErrorCode.STAFF_ACCOUNT_CHANGED);
        }
        const revokedSessions = await this.revokeStaffSessions(
          staffUserId,
          session,
        );
        return {
          audit: {
            action: 'STAFF_USER_ROLE_UPDATED',
            actorUserId: actorStaffId,
            metadata: {
              after: { role: updated.role, status: updated.status },
              before: { role: current.role, status: current.status },
              revokedSessionCount: revokedSessions,
            },
            result: 'SUCCESS',
            targetId: updated.id,
          },
          result: updated,
        };
      }, 'staff role update');
      return this.safeStaff(staff);
    } catch (error) {
      await this.auditRejectedMutation(
        actorStaffId,
        staffUserId,
        'STAFF_USER_ROLE_CHANGE_REJECTED',
        error,
      );
      throw error;
    }
  }

  async updateStatus(
    staffUserId: string,
    status: StaffStatus,
    actorStaffId: string,
  ) {
    try {
      if (staffUserId === actorStaffId && status === 'DISABLED') {
        throw new AppException(ErrorCode.STAFF_SELF_DISABLE_FORBIDDEN);
      }
      const staff = await this.withAuditedTransaction(async (session) => {
        const current = await this.staffUsers
          .findOne({ id: staffUserId })
          .session(session)
          .exec();
        if (!current) throw new AppException(ErrorCode.USER_NOT_FOUND);

        if (current.status === status) {
          return {
            audit: {
              action: 'STAFF_USER_STATUS_UPDATED',
              actorUserId: actorStaffId,
              metadata: {
                after: { role: current.role, status: current.status },
                before: { role: current.role, status: current.status },
              },
              result: 'NOOP',
              targetId: current.id,
            },
            result: current,
          };
        }

        if (
          status === 'DISABLED' &&
          current.role === 'ADMIN' &&
          current.status === 'ACTIVE'
        ) {
          await this.lockActiveAdminSurvivor(staffUserId, session);
        }

        const updated = await this.staffUsers
          .findOneAndUpdate(
            {
              id: staffUserId,
              role: current.role,
              status: current.status,
            },
            { $set: { status } },
            { returnDocument: 'after', session },
          )
          .exec();
        if (!updated) {
          throw new AppException(ErrorCode.STAFF_ACCOUNT_CHANGED);
        }
        const revokedSessions = await this.revokeStaffSessions(
          staffUserId,
          session,
        );
        return {
          audit: {
            action: 'STAFF_USER_STATUS_UPDATED',
            actorUserId: actorStaffId,
            metadata: {
              after: { role: updated.role, status: updated.status },
              before: { role: current.role, status: current.status },
              revokedSessionCount: revokedSessions,
            },
            result: 'SUCCESS',
            targetId: updated.id,
          },
          result: updated,
        };
      }, 'staff status update');
      return this.safeStaff(staff);
    } catch (error) {
      await this.auditRejectedMutation(
        actorStaffId,
        staffUserId,
        'STAFF_USER_STATUS_CHANGE_REJECTED',
        error,
      );
      throw error;
    }
  }

  private async lockActiveAdminSurvivor(
    staffUserId: string,
    session: ClientSession,
  ) {
    const survivor = await this.staffUsers
      .findOne({
        id: { $ne: staffUserId },
        role: 'ADMIN',
        status: 'ACTIVE',
      })
      .sort({ id: 1 })
      .select('id')
      .session(session)
      .lean()
      .exec();
    if (!survivor) {
      throw new AppException(ErrorCode.STAFF_LAST_ADMIN_REQUIRED);
    }

    const lock = await this.staffUsers
      .updateOne(
        { id: survivor.id, role: 'ADMIN', status: 'ACTIVE' },
        { $inc: { adminSafetyVersion: 1 } },
        { session, timestamps: false },
      )
      .exec();
    if (lock.matchedCount !== 1) {
      throw new AppException(ErrorCode.STAFF_ACCOUNT_CHANGED);
    }
  }

  private async revokeStaffSessions(
    staffUserId: string,
    session: ClientSession,
  ) {
    const result = await this.refreshTokens
      .updateMany(
        { revokedAt: null, staffUserId },
        { $set: { revokedAt: new Date() } },
        { session, timestamps: false },
      )
      .exec();
    return result.modifiedCount;
  }

  private async withAuditedTransaction<T>(
    operation: (
      session: ClientSession,
    ) => Promise<{ audit: StaffAuditEntry; result: T }>,
    description: string,
  ): Promise<T> {
    const session = await this.staffUsers.db.startSession();
    let transactionResult: T | undefined;
    let auditFailure: unknown;

    try {
      await session.withTransaction(async () => {
        auditFailure = undefined;
        const { audit, result } = await operation(session);
        try {
          await this.auditLogs.create(
            [{ ...audit, targetType: 'STAFF_USER' }],
            { session },
          );
        } catch (error) {
          auditFailure = error;
          throw error;
        }
        transactionResult = result;
      });
    } catch (error) {
      if (auditFailure !== undefined) {
        const failureName =
          auditFailure instanceof Error ? auditFailure.name : 'UnknownError';
        const failureCode =
          typeof auditFailure === 'object' &&
          auditFailure !== null &&
          'code' in auditFailure &&
          (typeof auditFailure.code === 'string' ||
            typeof auditFailure.code === 'number')
            ? ` (${auditFailure.code})`
            : '';
        this.logger.error(
          `Staff audit delivery failed during ${description}: ${failureName}${failureCode}`,
        );
        throw new AppException(ErrorCode.STAFF_AUDIT_WRITE_FAILED);
      }
      throw error;
    } finally {
      await session.endSession();
    }

    if (transactionResult === undefined) {
      throw new AppException(ErrorCode.STAFF_ACCOUNT_CHANGED);
    }
    return transactionResult;
  }

  private safeStaff(staff: StaffUser) {
    return {
      createdAt: staff.createdAt,
      email: staff.email,
      fullName: staff.fullName,
      id: staff.id,
      lastLoginAt: staff.lastLoginAt ?? null,
      role: staff.role,
      status: staff.status,
      updatedAt: staff.updatedAt,
    };
  }

  private async auditRejectedMutation(
    actorUserId: string,
    targetId: string,
    action: string,
    error: unknown,
  ) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? error.code
        : undefined;
    if (
      code !== ErrorCode.STAFF_ADMIN_SELF_DEMOTION_FORBIDDEN &&
      code !== ErrorCode.STAFF_SELF_DISABLE_FORBIDDEN &&
      code !== ErrorCode.STAFF_LAST_ADMIN_REQUIRED
    ) {
      return;
    }

    try {
      await this.auditLogs.create({
        action,
        actorUserId,
        metadata: { reason: code },
        result: 'FAILED',
        targetId,
        targetType: 'STAFF_USER',
      });
    } catch {
      this.logger.error('Rejected staff mutation audit delivery failed');
    }
  }
}
