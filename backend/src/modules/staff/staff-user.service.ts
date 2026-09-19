import { Injectable, Inject } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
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

@Injectable()
export class StaffUserService {
  constructor(
    @InjectModel(StaffUser.name) private readonly staffUsers: Model<StaffUser>,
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
    const existing = await this.staffUsers.exists({ email });
    if (existing) throw new AppException(ErrorCode.DUPLICATE_RESOURCE);
    const staff = await this.staffUsers.create({
      email,
      fullName: input.fullName.trim(),
      passwordHash: await this.passwordHasher.hash(input.initialPassword),
      role: input.role,
      status: 'ACTIVE',
    });
    await this.audit(actorStaffId, 'STAFF_USER_CREATED', staff.id, {
      role: staff.role,
    });
    return this.safeStaff(staff);
  }

  async updateRole(staffUserId: string, role: StaffRole, actorStaffId: string) {
    const staff = await this.staffUsers
      .findOneAndUpdate({ id: staffUserId }, { $set: { role } }, { returnDocument: 'after' })
      .exec();
    if (!staff) throw new AppException(ErrorCode.USER_NOT_FOUND);
    await this.audit(actorStaffId, 'STAFF_USER_ROLE_UPDATED', staff.id, {
      role,
    });
    return this.safeStaff(staff);
  }

  async updateStatus(
    staffUserId: string,
    status: StaffStatus,
    actorStaffId: string,
  ) {
    if (staffUserId === actorStaffId && status === 'DISABLED') {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN);
    }
    const staff = await this.staffUsers
      .findOneAndUpdate(
        { id: staffUserId },
        { $set: { status } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!staff) throw new AppException(ErrorCode.USER_NOT_FOUND);
    await this.audit(actorStaffId, 'STAFF_USER_STATUS_UPDATED', staff.id, {
      status,
    });
    return this.safeStaff(staff);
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

  private async audit(
    actorUserId: string,
    action: string,
    targetId: string,
    metadata: Record<string, unknown>,
  ) {
    try {
      await this.auditLogs.create({
        action,
        actorUserId,
        metadata,
        result: 'SUCCESS',
        targetId,
        targetType: 'STAFF_USER',
      });
    } catch {
      // A user-management action should not be rolled back solely by its audit sink.
    }
  }
}
