import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';

export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'LOCKED';

export interface User {
  createdAt: Date;
  email: string;
  id: string;
  name: string;
  passwordHash: string;
  permissions: Permission[];
  refreshTokens: StoredRefreshToken[];
  roles: Role[];
  status: UserStatus;
  updatedAt: Date;
}

export interface StoredRefreshToken {
  expiresAt: Date;
  id: string;
  revokedAt?: Date;
  tokenHash: string;
}
