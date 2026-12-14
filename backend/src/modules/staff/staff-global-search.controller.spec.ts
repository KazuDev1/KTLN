import 'reflect-metadata';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { PERMISSIONS_KEY } from '@common/decorators/permissions.decorator';
import { ROLES_KEY } from '@common/decorators/roles.decorator';
import { STAFF_ONLY_KEY } from '@common/decorators/staff-only.decorator';
import { StaffGlobalSearchController } from './staff-global-search.controller';

describe('StaffGlobalSearchController access policy', () => {
  it('requires staff identity, admin/employee role, and both data-read permissions', () => {
    expect(
      Reflect.getMetadata(STAFF_ONLY_KEY, StaffGlobalSearchController),
    ).toBe(true);
    expect(Reflect.getMetadata(ROLES_KEY, StaffGlobalSearchController)).toEqual(
      [Role.ADMIN, Role.EMPLOYEE],
    );
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, StaffGlobalSearchController),
    ).toEqual([Permission.USER_READ, Permission.FINANCIAL_DATA_READ]);
  });
});
