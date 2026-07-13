import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';

export interface AuthenticatedUser {
  email: string;
  id: string;
  permissions: Permission[];
  roles: Role[];
}
