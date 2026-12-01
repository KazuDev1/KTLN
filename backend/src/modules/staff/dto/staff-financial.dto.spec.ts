import { mapStaffSavingsAccount } from './staff-financial.dto';

describe('staff financial DTO mappers', () => {
  it('maps savings accounts', () => {
    expect(
      mapStaffSavingsAccount({
        id: '8',
        productId: '2',
        clientId: '17',
        currencyCode: 'VND',
        availableBalance: 0,
        status: 'ACTIVE',
      }),
    ).toMatchObject({ id: '8', clientId: '17', productId: '2' });
  });
});
