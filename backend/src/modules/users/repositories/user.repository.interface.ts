import { User } from '../user.types';

export interface CreateUserInput {
  email: string;
  name: string;
  passwordHash: string;
  permissions?: User['permissions'];
  roles?: User['roles'];
  status?: User['status'];
}

export interface UpdateUserInput {
  name?: string;
  permissions?: User['permissions'];
  roles?: User['roles'];
  status?: User['status'];
}

export interface UserRepository {
  addRefreshToken(
    userId: string,
    token: User['refreshTokens'][number],
  ): Promise<void>;
  create(input: CreateUserInput): Promise<User>;
  findAll(): Promise<User[]>;
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  revokeRefreshToken(userId: string, refreshTokenId: string): Promise<void>;
  update(userId: string, input: UpdateUserInput): Promise<User | null>;
}

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
