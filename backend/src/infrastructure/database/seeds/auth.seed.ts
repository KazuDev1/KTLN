import { PrismaClient, RoleCode } from '@prisma/client';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';

export interface AuthSeedConfig {
  adminEmail: string;
  adminName: string;
  adminPassword: string;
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
  prisma: PrismaClient,
  passwordHasher: PasswordHasher,
  config: AuthSeedConfig,
): Promise<void> {
  const normalizedEmail = config.adminEmail.toLowerCase();

  for (const role of Object.values(Role)) {
    await prisma.role.upsert({
      create: {
        code: role,
        description: roleDescriptions[role],
      },
      update: {
        description: roleDescriptions[role],
      },
      where: {
        code: role,
      },
    });
  }

  for (const permission of Object.values(Permission)) {
    await prisma.permission.upsert({
      create: {
        code: permission,
        description: permissionDescriptions[permission],
      },
      update: {
        description: permissionDescriptions[permission],
      },
      where: {
        code: permission,
      },
    });
  }

  for (const [role, permissions] of Object.entries(rolePermissions) as Array<
    [Role, Permission[]]
  >) {
    const roleRecord = await prisma.role.findUniqueOrThrow({
      where: {
        code: role,
      },
    });

    for (const permission of permissions) {
      const permissionRecord = await prisma.permission.findUniqueOrThrow({
        where: {
          code: permission,
        },
      });

      await prisma.rolePermission.upsert({
        create: {
          permissionId: permissionRecord.id,
          roleId: roleRecord.id,
        },
        update: {},
        where: {
          roleId_permissionId: {
            permissionId: permissionRecord.id,
            roleId: roleRecord.id,
          },
        },
      });
    }
  }

  const adminUser = await prisma.user.upsert({
    create: {
      email: normalizedEmail,
      name: config.adminName,
      passwordHash: await passwordHasher.hash(config.adminPassword),
      status: 'ACTIVE',
    },
    update: {
      name: config.adminName,
      status: 'ACTIVE',
    },
    where: {
      email: normalizedEmail,
    },
  });
  const roles = await prisma.role.findMany({
    where: {
      code: {
        in: [Role.ADMIN as RoleCode, Role.EMPLOYEE as RoleCode],
      },
    },
  });

  for (const role of roles) {
    await prisma.userRole.upsert({
      create: {
        roleId: role.id,
        userId: adminUser.id,
      },
      update: {},
      where: {
        userId_roleId: {
          roleId: role.id,
          userId: adminUser.id,
        },
      },
    });
  }
}
