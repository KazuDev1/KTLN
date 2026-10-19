import 'reflect-metadata';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { PERMISSIONS_KEY } from '@common/decorators/permissions.decorator';
import { ROLES_KEY } from '@common/decorators/roles.decorator';
import { StaffUserController } from './staff-user.controller';

describe('StaffUserController fixed permission guards', () => {
  it('keeps ADMIN role protection and aligns each endpoint with its fixed permission', () => {
    expect(Reflect.getMetadata(ROLES_KEY, StaffUserController)).toEqual([
      Role.ADMIN,
    ]);

    const expectedPermissions: Array<
      [
        keyof Pick<
          StaffUserController,
          'list' | 'create' | 'updateRole' | 'updateStatus'
        >,
        Permission,
      ]
    > = [
      ['list', Permission.USER_READ],
      ['create', Permission.USER_CREATE],
      ['updateRole', Permission.USER_UPDATE],
      ['updateStatus', Permission.USER_UPDATE],
    ];

    for (const [methodName, permission] of expectedPermissions) {
      const handler = StaffUserController.prototype[methodName];
      expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
        permission,
      ]);
    }
  });
});
