import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import {
  RefreshToken,
  RoleDefinition,
  User as UserRecord,
} from '@infra/database/schemas/database.schemas';
import {
  CreateUserInput,
  UpdateUserInput,
  UserRepository,
} from './user.repository.interface';
import { StoredRefreshToken, User } from '../user.types';

@Injectable()
export class MongodbUserRepository implements UserRepository {
  constructor(
    @InjectModel(UserRecord.name)
    private readonly users: Model<UserRecord>,
    @InjectModel(RefreshToken.name)
    private readonly refreshTokens: Model<RefreshToken>,
    @InjectModel(RoleDefinition.name)
    private readonly roleDefinitions: Model<RoleDefinition>,
  ) {}

  async addRefreshToken(
    userId: string,
    token: StoredRefreshToken,
  ): Promise<void> {
    await this.refreshTokens.create({
      expiresAt: token.expiresAt,
      id: token.id,
      tokenHash: token.tokenHash,
      userId,
    });
  }

  async create(input: CreateUserInput): Promise<User> {
    const user = await this.users.create({
      email: input.email.toLowerCase(),
      name: input.name,
      passwordHash: input.passwordHash,
      permissions: this.uniquePermissions(input.permissions ?? []),
      roles: this.uniqueRoles(input.roles ?? []),
      status: input.status ?? 'ACTIVE',
    });
    return this.toDomainUser(
      await this.requiredUser(user.id),
      [],
      await this.rolePermissions(user.roles),
    );
  }

  async findAll(): Promise<User[]> {
    const users = await this.users
      .find()
      .select('+passwordHash')
      .sort({ createdAt: 1 })
      .lean()
      .exec();
    return Promise.all(
      users.map(async (user) =>
        this.toDomainUser(
          user,
          await this.tokensForUser(user.id),
          await this.rolePermissions(user.roles),
        ),
      ),
    );
  }

  async findByEmail(email: string): Promise<User | null> {
    const user = await this.users
      .findOne({ email: email.toLowerCase() })
      .select('+passwordHash')
      .lean()
      .exec();
    return user
      ? this.toDomainUser(
          user,
          await this.tokensForUser(user.id),
          await this.rolePermissions(user.roles),
        )
      : null;
  }

  async findById(id: string): Promise<User | null> {
    const user = await this.users
      .findOne({ id })
      .select('+passwordHash')
      .lean()
      .exec();
    return user
      ? this.toDomainUser(
          user,
          await this.tokensForUser(user.id),
          await this.rolePermissions(user.roles),
        )
      : null;
  }

  async revokeRefreshToken(
    userId: string,
    refreshTokenId: string,
  ): Promise<void> {
    await this.refreshTokens
      .updateOne(
        { id: refreshTokenId, userId },
        { $set: { revokedAt: new Date() } },
      )
      .exec();
  }

  async update(userId: string, input: UpdateUserInput): Promise<User | null> {
    const update: Record<string, unknown> = {};
    if (input.name !== undefined) update.name = input.name;
    if (input.status !== undefined) update.status = input.status;
    if (input.roles !== undefined) update.roles = this.uniqueRoles(input.roles);
    if (input.permissions !== undefined) {
      update.permissions = this.uniquePermissions(input.permissions);
    }

    const user = await this.users
      .findOneAndUpdate(
        { id: userId },
        { $set: update },
        { returnDocument: 'after' },
      )
      .select('+passwordHash')
      .lean()
      .exec();
    return user
      ? this.toDomainUser(
          user,
          await this.tokensForUser(user.id),
          await this.rolePermissions(user.roles),
        )
      : null;
  }

  private async requiredUser(id: string) {
    const user = await this.users
      .findOne({ id })
      .select('+passwordHash')
      .lean()
      .orFail()
      .exec();
    return user;
  }

  private async tokensForUser(userId: string): Promise<StoredRefreshToken[]> {
    const tokens = await this.refreshTokens
      .find({ userId })
      .select('+tokenHash')
      .lean()
      .exec();
    return tokens.map((token) => ({
      expiresAt: token.expiresAt,
      id: token.id,
      revokedAt: token.revokedAt ?? undefined,
      tokenHash: token.tokenHash,
    }));
  }

  private async rolePermissions(roles: Role[]): Promise<Permission[]> {
    if (roles.length === 0) return [];
    const definitions = await this.roleDefinitions
      .find({ code: { $in: roles } })
      .lean()
      .exec();
    return this.uniquePermissions(
      definitions.flatMap((definition) => definition.permissions),
    );
  }

  private toDomainUser(
    user: {
      createdAt: Date;
      email: string;
      id: string;
      name: string;
      passwordHash: string;
      permissions: Permission[];
      roles: Role[];
      status: User['status'];
      updatedAt: Date;
    },
    refreshTokens: StoredRefreshToken[],
    rolePermissions: Permission[],
  ): User {
    return {
      createdAt: user.createdAt,
      email: user.email,
      id: user.id,
      name: user.name,
      passwordHash: user.passwordHash,
      permissions: this.uniquePermissions([
        ...rolePermissions,
        ...user.permissions,
      ]),
      refreshTokens,
      roles: this.uniqueRoles(user.roles),
      status: user.status,
      updatedAt: user.updatedAt,
    };
  }

  private uniquePermissions(permissions: Permission[]): Permission[] {
    return [...new Set(permissions)];
  }

  private uniqueRoles(roles: Role[]): Role[] {
    return [...new Set(roles)];
  }
}
