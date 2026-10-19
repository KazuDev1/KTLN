import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Permission } from '@common/constants/permission.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AuditLog } from '@infra/database/schemas/database.schemas';
import {
  STAFF_ROLES,
  staffPermissions,
  type StaffRole,
} from '@modules/staff/constants/staff.constants';
import { StaffRolePolicy } from './schemas/staff-role-policy.schema';

export const ADMIN_PROTECTED_PERMISSIONS: Permission[] = [
  Permission.USER_MANAGE,
  Permission.USER_READ,
  Permission.USER_CREATE,
  Permission.USER_UPDATE,
  Permission.SYSTEM_CONFIG_MANAGE,
];
export const ADMIN_ONLY_PERMISSIONS: Permission[] = [
  Permission.USER_MANAGE,
  Permission.USER_CREATE,
  Permission.USER_UPDATE,
];

@Injectable()
export class StaffAuthorizationService {
  constructor(
    @InjectModel(StaffRolePolicy.name)
    private readonly policies: Model<StaffRolePolicy>,
    @InjectModel(AuditLog.name) private readonly audit: Model<AuditLog>,
  ) {}

  async policy(role: StaffRole) {
    const stored = await this.policies.findById(role).lean().exec();
    return {
      permissions: stored ? stored.permissions : staffPermissions(role),
      revision: stored?.revision ?? 0,
    };
  }

  async permissions(role: StaffRole): Promise<Permission[]> {
    // Read on every request: revocation applies to existing access tokens and across processes.
    return (await this.policy(role)).permissions;
  }

  async update(
    role: string,
    permissions: string[],
    revision: number,
    actor: AuthenticatedUser,
  ) {
    if (!Number.isSafeInteger(revision) || revision < 0)
      throw new BadRequestException('Phiên bản quyền không hợp lệ.');
    if (!STAFF_ROLES.includes(role as StaffRole))
      throw new BadRequestException('Vai trò không hợp lệ.');
    if (actor.actorType !== 'STAFF' || !actor.roles.includes('ADMIN'))
      throw new ForbiddenException();
    const actorPolicy = await this.policy('ADMIN');
    const actorPermissions = actorPolicy.permissions;
    if (!actorPermissions.includes(Permission.USER_MANAGE))
      throw new ForbiddenException();
    if (
      new Set(permissions).size !== permissions.length ||
      permissions.some(
        (key) => !Object.values(Permission).includes(key as Permission),
      )
    ) {
      throw new BadRequestException('Danh sách quyền không hợp lệ.');
    }
    const targetRole = role as StaffRole;
    const next = permissions as Permission[];
    if (
      targetRole === 'ADMIN' &&
      ADMIN_PROTECTED_PERMISSIONS.some((key) => !next.includes(key))
    ) {
      throw new BadRequestException(
        'Phải giữ quyền quản trị hệ thống và quản trị nhân viên của Admin.',
      );
    }
    if (
      targetRole === 'EMPLOYEE' &&
      ADMIN_ONLY_PERMISSIONS.some((key) => next.includes(key))
    ) {
      throw new BadRequestException(
        'Quyền quản trị nhân viên chỉ dành cho Admin.',
      );
    }
    const current = await this.policy(targetRole);
    if (current.revision !== revision)
      throw new ConflictException(
        'Quyền đã được cập nhật. Hãy tải lại trước khi lưu.',
      );
    if (
      next.some(
        (key) =>
          !current.permissions.includes(key) && !actorPermissions.includes(key),
      )
    ) {
      throw new ForbiddenException(
        'Không được cấp quyền vượt thẩm quyền hiện tại.',
      );
    }
    const session = await this.policies.db.startSession();
    try {
      let result!: {
        code: StaffRole;
        permissions: Permission[];
        revision: number;
      };
      await session.withTransaction(async () => {
        // Serialize delegated grants with concurrent edits to the grantor's role.
        const actorLock = await this.policies
          .updateOne(
            { _id: 'ADMIN', revision: actorPolicy.revision },
            {
              $inc: { authorizationSerial: 1 },
              $setOnInsert: {
                permissions: actorPermissions,
                revision: actorPolicy.revision,
                updatedBy: actor.id,
              },
            },
            { session, upsert: actorPolicy.revision === 0 },
          )
          .exec();
        if (!actorLock.matchedCount && !actorLock.upsertedCount)
          throw new ConflictException(
            'Thẩm quyền của bạn đã thay đổi. Hãy tải lại.',
          );
        const updated = await this.policies
          .findOneAndUpdate(
            { _id: targetRole, revision },
            {
              $set: { permissions: [...next].sort(), updatedBy: actor.id },
              $inc: { revision: 1 },
            },
            {
              session,
              returnDocument: 'after',
              upsert: revision === 0,
              runValidators: true,
            },
          )
          .lean()
          .exec();
        if (!updated)
          throw new ConflictException('Quyền đã thay đổi. Hãy tải lại.');
        await this.audit.create(
          [
            {
              action: 'STAFF_ROLE_PERMISSIONS_UPDATED',
              actorUserId: actor.id,
              targetType: 'STAFF_ROLE',
              targetId: targetRole,
              result: 'SUCCESS',
              metadata: {
                before: current.permissions,
                after: updated.permissions,
                revision: updated.revision,
              },
            },
          ],
          { session },
        );
        result = {
          code: targetRole,
          permissions: updated.permissions,
          revision: updated.revision,
        };
      });
      return result;
    } catch (error) {
      if ((error as { code?: number }).code === 11000)
        throw new ConflictException('Quyền đã thay đổi. Hãy tải lại.');
      throw error;
    } finally {
      await session.endSession();
    }
  }
}
