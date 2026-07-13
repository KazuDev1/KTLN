import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';

export interface TokenPayload {
  email: string;
  permissions: Permission[];
  roles: Role[];
  sub: string;
  tokenType: 'access' | 'refresh';
}
