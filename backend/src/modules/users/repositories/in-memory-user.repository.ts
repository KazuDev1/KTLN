import { randomUUID } from 'crypto';
import {
  CreateUserInput,
  UpdateUserInput,
  UserRepository,
} from './user.repository.interface';
import { User } from '../user.types';

export class InMemoryUserRepository implements UserRepository {
  private readonly users = new Map<string, User>();

  addRefreshToken(
    userId: string,
    token: User['refreshTokens'][number],
  ): Promise<void> {
    const user = this.users.get(userId);

    if (!user) {
      return Promise.resolve();
    }

    user.refreshTokens.push(token);
    user.updatedAt = new Date();

    return Promise.resolve();
  }

  create(input: CreateUserInput): Promise<User> {
    const now = new Date();
    const user: User = {
      createdAt: now,
      email: input.email.toLowerCase(),
      id: randomUUID(),
      name: input.name,
      passwordHash: input.passwordHash,
      permissions: input.permissions ?? [],
      refreshTokens: [],
      roles: input.roles ?? [],
      status: input.status ?? 'ACTIVE',
      updatedAt: now,
    };

    this.users.set(user.id, user);

    return Promise.resolve(user);
  }

  findAll(): Promise<User[]> {
    return Promise.resolve([...this.users.values()]);
  }

  findByEmail(email: string): Promise<User | null> {
    const normalizedEmail = email.toLowerCase();
    const user =
      [...this.users.values()].find((user) => user.email === normalizedEmail) ??
      null;

    return Promise.resolve(user);
  }

  findById(id: string): Promise<User | null> {
    return Promise.resolve(this.users.get(id) ?? null);
  }

  revokeRefreshToken(userId: string, refreshTokenId: string): Promise<void> {
    const user = this.users.get(userId);

    if (!user) {
      return Promise.resolve();
    }

    const token = user.refreshTokens.find((item) => item.id === refreshTokenId);

    if (token) {
      token.revokedAt = new Date();
      user.updatedAt = new Date();
    }

    return Promise.resolve();
  }

  update(userId: string, input: UpdateUserInput): Promise<User | null> {
    const user = this.users.get(userId);

    if (!user) {
      return Promise.resolve(null);
    }

    const updatedUser: User = {
      ...user,
      ...input,
      updatedAt: new Date(),
    };

    this.users.set(userId, updatedUser);

    return Promise.resolve(updatedUser);
  }
}
