import { Injectable } from '@nestjs/common';
import { Prisma, UserStatus as PrismaUserStatus } from '@prisma/client';
import { PrismaService } from '@infra/database/prisma.service';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import {
  CreateUserInput,
  UpdateUserInput,
  UserRepository,
} from './user.repository.interface';
import { StoredRefreshToken, User, UserStatus } from '../user.types';

const userInclude = {
  refreshTokens: true,
  userPermissions: {
    include: {
      permission: true,
    },
  },
  userRoles: {
    include: {
      role: {
        include: {
          rolePermissions: {
            include: {
              permission: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.UserInclude;

type PrismaUserWithRelations = Prisma.UserGetPayload<{
  include: typeof userInclude;
}>;

@Injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async addRefreshToken(
    userId: string,
    token: StoredRefreshToken,
  ): Promise<void> {
    await this.prisma.refreshToken.create({
      data: {
        expiresAt: token.expiresAt,
        id: token.id,
        tokenHash: token.tokenHash,
        userId,
      },
    });
  }

  async create(input: CreateUserInput): Promise<User> {
    const user = await this.prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        name: input.name,
        passwordHash: input.passwordHash,
        status: this.toPrismaStatus(input.status ?? 'ACTIVE'),
        userPermissions: {
          create: this.toUniquePermissions(input.permissions ?? []).map(
            (permission) => ({
              permission: {
                connect: {
                  code: permission,
                },
              },
            }),
          ),
        },
        userRoles: {
          create: this.toUniqueRoles(input.roles ?? []).map((role) => ({
            role: {
              connect: {
                code: role,
              },
            },
          })),
        },
      },
      include: userInclude,
    });

    return this.toDomainUser(user);
  }

  async findAll(): Promise<User[]> {
    const users = await this.prisma.user.findMany({
      include: userInclude,
      orderBy: {
        createdAt: 'asc',
      },
    });

    return users.map((user) => this.toDomainUser(user));
  }

  async findByEmail(email: string): Promise<User | null> {
    const user = await this.prisma.user.findUnique({
      include: userInclude,
      where: {
        email: email.toLowerCase(),
      },
    });

    return user ? this.toDomainUser(user) : null;
  }

  async findById(id: string): Promise<User | null> {
    const user = await this.prisma.user.findUnique({
      include: userInclude,
      where: {
        id,
      },
    });

    return user ? this.toDomainUser(user) : null;
  }

  async revokeRefreshToken(
    userId: string,
    refreshTokenId: string,
  ): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      data: {
        revokedAt: new Date(),
      },
      where: {
        id: refreshTokenId,
        userId,
      },
    });
  }

  async update(userId: string, input: UpdateUserInput): Promise<User | null> {
    const existingUser = await this.prisma.user.findUnique({
      where: {
        id: userId,
      },
    });

    if (!existingUser) {
      return null;
    }

    const user = await this.prisma.$transaction(async (transaction) => {
      if (input.roles) {
        await transaction.userRole.deleteMany({
          where: {
            userId,
          },
        });
      }

      if (input.permissions) {
        await transaction.userPermission.deleteMany({
          where: {
            userId,
          },
        });
      }

      return transaction.user.update({
        data: {
          name: input.name,
          status: input.status ? this.toPrismaStatus(input.status) : undefined,
          userPermissions: input.permissions
            ? {
                create: this.toUniquePermissions(input.permissions).map(
                  (permission) => ({
                    permission: {
                      connect: {
                        code: permission,
                      },
                    },
                  }),
                ),
              }
            : undefined,
          userRoles: input.roles
            ? {
                create: this.toUniqueRoles(input.roles).map((role) => ({
                  role: {
                    connect: {
                      code: role,
                    },
                  },
                })),
              }
            : undefined,
        },
        include: userInclude,
        where: {
          id: userId,
        },
      });
    });

    return this.toDomainUser(user);
  }

  private toDomainUser(user: PrismaUserWithRelations): User {
    const rolePermissions = user.userRoles.flatMap((userRole) =>
      userRole.role.rolePermissions.map(
        (rolePermission) => rolePermission.permission.code,
      ),
    );
    const directPermissions = user.userPermissions.map(
      (userPermission) => userPermission.permission.code,
    );

    return {
      createdAt: user.createdAt,
      email: user.email,
      id: user.id,
      name: user.name,
      passwordHash: user.passwordHash,
      permissions: this.toUniquePermissions([
        ...rolePermissions,
        ...directPermissions,
      ]),
      refreshTokens: user.refreshTokens.map((token) => ({
        expiresAt: token.expiresAt,
        id: token.id,
        revokedAt: token.revokedAt ?? undefined,
        tokenHash: token.tokenHash,
      })),
      roles: this.toUniqueRoles(
        user.userRoles.map((userRole) => userRole.role.code),
      ),
      status: user.status,
      updatedAt: user.updatedAt,
    };
  }

  private toPrismaStatus(status: UserStatus): PrismaUserStatus {
    return status;
  }

  private toUniquePermissions(permissions: Permission[]): Permission[] {
    return [...new Set(permissions)];
  }

  private toUniqueRoles(roles: Role[]): Role[] {
    return [...new Set(roles)];
  }
}
