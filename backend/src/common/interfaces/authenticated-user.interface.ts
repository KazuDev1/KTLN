import { Permission } from '@common/constants/permission.constant';

export interface AuthenticatedUser {
  email?: string;
  id: string;
  permissions: Array<Permission | string>;
  phoneNumber?: string;
  role?: string;
  roles: string[];
  status?: string;
}
