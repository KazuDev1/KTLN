import { SetMetadata } from '@nestjs/common';
import { Permission } from '@common/constants/permission.constant';

export const PERMISSIONS_KEY = 'permissions';

export const Permissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
