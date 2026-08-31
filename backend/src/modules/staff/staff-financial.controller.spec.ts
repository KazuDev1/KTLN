import { PERMISSIONS_KEY } from '@common/decorators/permissions.decorator';
import { STAFF_ONLY_KEY } from '@common/decorators/staff-only.decorator';
import { Permission } from '@common/constants/permission.constant';
import { StaffFinancialController } from './staff-financial.controller';

describe('StaffFinancialController', () => {
  it('is staff-only and requires financial read permission', () => {
    expect(Reflect.getMetadata(STAFF_ONLY_KEY, StaffFinancialController)).toBe(
      true,
    );
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, StaffFinancialController),
    ).toEqual([Permission.FINANCIAL_DATA_READ]);
  });
});
