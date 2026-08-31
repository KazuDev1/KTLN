import 'reflect-metadata';
import { ROLES_KEY } from '@common/decorators/roles.decorator';
import { STAFF_ONLY_KEY } from '@common/decorators/staff-only.decorator';
import { Role } from '@common/constants/role.constant';
import { StaffCustomerDirectoryController } from './staff-customer-directory.controller';

describe('StaffCustomerDirectoryController', () => {
  it('protects both customer directories with staff ADMIN/EMPLOYEE authorization', () => {
    expect(
      Reflect.getMetadata(STAFF_ONLY_KEY, StaffCustomerDirectoryController),
    ).toBe(true);
    expect(
      Reflect.getMetadata(ROLES_KEY, StaffCustomerDirectoryController),
    ).toEqual([Role.ADMIN, Role.EMPLOYEE]);
  });
});
