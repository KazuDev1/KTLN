import { SetMetadata } from '@nestjs/common';
import { AuthorizationRole } from '@common/constants/role.constant';

export const ROLES_KEY = 'roles';

export const Roles = (...roles: AuthorizationRole[]) =>
  SetMetadata(ROLES_KEY, roles);
