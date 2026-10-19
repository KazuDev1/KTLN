import { Model } from 'mongoose';
import { StaffUser } from './schemas/staff-user.schema';
import { StaffRolesService } from './staff-roles.service';
import { StaffAuthorizationService } from '@modules/auth/staff-authorization.service';
import { staffPermissions } from './constants/staff.constants';

function query<T>(value: T) {
  return { exec: jest.fn().mockResolvedValue(value) };
}

describe('StaffRolesService', () => {
  it('builds the catalog with per-role staff counts and permissions', async () => {
    const aggregate = jest.fn().mockReturnValue(
      query([
        { _id: 'ADMIN', total: 2, active: 1 },
        { _id: 'EMPLOYEE', total: 3, active: 3 },
      ]),
    );
    const staffUsers = {
      aggregate,
    } as unknown as Model<StaffUser>;
    const service = new StaffRolesService(staffUsers, {
      policy: async (role: 'ADMIN' | 'EMPLOYEE') => ({
        permissions: staffPermissions(role),
        revision: 0,
      }),
    } as StaffAuthorizationService);

    const catalog = await service.getRoleCatalog();

    expect(catalog.roles).toHaveLength(2);
    const admin = catalog.roles.find((role) => role.code === 'ADMIN');
    expect(admin).toMatchObject({ staffCount: 2, activeStaffCount: 1 });
    expect(admin?.permissions).toContain('SYSTEM_CONFIG_MANAGE');
    const employee = catalog.roles.find((role) => role.code === 'EMPLOYEE');
    expect(employee?.permissions).not.toContain('SYSTEM_CONFIG_MANAGE');
    expect(employee?.permissions).toContain('FUNDING_REFUND_RETRY');
    expect(employee?.permissions).not.toContain('INVESTMENT_REFUND');
    expect(catalog.permissions.length).toBeGreaterThan(0);
    expect(catalog.p2pRoles.map((role) => role.code)).toEqual([
      'BORROWER',
      'INVESTOR',
      'LENDER',
    ]);
  });
});
