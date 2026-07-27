import { Model } from 'mongoose';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import {
  PermissionDefinition,
  RoleDefinition,
  User,
} from '../schemas/database.schemas';

export interface AuthSeedConfig {
  adminEmail: string;
  adminName: string;
  adminPassword: string;
}

export interface AuthSeedModels {
  permissions: Model<PermissionDefinition>;
  roles: Model<RoleDefinition>;
  users: Model<User>;
}

const roleDescriptions: Record<Role, string> = {
  [Role.ACCOUNTANT]: 'Finance and payroll operations',
  [Role.ADMIN]: 'System administrator',
  [Role.EMPLOYEE]: 'Employee self-service access',
  [Role.HR]: 'Human resources operations',
  [Role.MANAGER]: 'People manager',
  [Role.SUPER_ADMIN]: 'Full platform administration',
};

const permissionDescriptions: Record<Permission, string> = {
  [Permission.SYSTEM_CONFIG_MANAGE]: 'Manage system configuration',
  [Permission.USER_CREATE]: 'Create users',
  [Permission.USER_MANAGE]: 'Manage all user settings',
  [Permission.USER_READ]: 'Read users',
  [Permission.USER_UPDATE]: 'Update users',
};

const rolePermissions: Record<Role, Permission[]> = {
  [Role.ACCOUNTANT]: [Permission.USER_READ],
  [Role.ADMIN]: [
    Permission.SYSTEM_CONFIG_MANAGE,
    Permission.USER_CREATE,
    Permission.USER_MANAGE,
    Permission.USER_READ,
    Permission.USER_UPDATE,
  ],
  [Role.EMPLOYEE]: [],
  [Role.HR]: [
    Permission.USER_CREATE,
    Permission.USER_READ,
    Permission.USER_UPDATE,
  ],
  [Role.MANAGER]: [Permission.USER_READ],
  [Role.SUPER_ADMIN]: [
    Permission.SYSTEM_CONFIG_MANAGE,
    Permission.USER_CREATE,
    Permission.USER_MANAGE,
    Permission.USER_READ,
    Permission.USER_UPDATE,
  ],
};

export async function seedAuthData(
  models: AuthSeedModels,
  passwordHasher: PasswordHasher,
  config: AuthSeedConfig,
): Promise<void> {
  const normalizedEmail = config.adminEmail.toLowerCase();

  await Promise.all(
    Object.values(Permission).map((permission) =>
      models.permissions.updateOne(
        { code: permission },
        {
          $set: { description: permissionDescriptions[permission] },
          $setOnInsert: { code: permission },
        },
        { runValidators: true, upsert: true },
      ),
    ),
  );

  await Promise.all(
    Object.values(Role).map((role) =>
      models.roles.updateOne(
        { code: role },
        {
          $set: {
            description: roleDescriptions[role],
            permissions: rolePermissions[role],
          },
          $setOnInsert: { code: role },
        },
        { runValidators: true, upsert: true },
      ),
    ),
  );

  await models.users.updateOne(
    { email: normalizedEmail },
    {
      $set: {
        name: config.adminName,
        roles: [Role.ADMIN, Role.EMPLOYEE],
        status: 'ACTIVE',
      },
      $setOnInsert: {
        email: normalizedEmail,
        passwordHash: await passwordHasher.hash(config.adminPassword),
        permissions: [],
      },
    },
    { runValidators: true, upsert: true },
  );
}
