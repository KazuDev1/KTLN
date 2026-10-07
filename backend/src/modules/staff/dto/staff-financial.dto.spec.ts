import {
  mapStaffCharge,
  mapStaffClient,
  mapStaffLoanProduct,
  mapStaffSavingsAccount,
  mapStaffSavingsProduct,
} from './staff-financial.dto';

describe('staff financial DTO mappers', () => {
  it('maps client data without upstream-only fields', () => {
    expect(
      mapStaffClient({
        id: '17',
        accountNo: '000017',
        externalId: 'user-1',
        officeId: 1,
        status: 'Active',
      }),
    ).toEqual({
      accountNo: '****0017',
      phoneNumber: undefined,
      externalId: 'user-1',
      id: '17',
      officeId: 1,
      status: 'Active',
    });
  });

  it('maps product currency to the application field', () => {
    expect(
      mapStaffLoanProduct({
        id: 3,
        name: 'Personal',
        shortName: 'PERS',
        currency: { code: 'VND' },
      } as unknown as Parameters<typeof mapStaffLoanProduct>[0]),
    ).toMatchObject({
      currencyCode: 'VND',
      id: 3,
    });
  });

  it('maps savings accounts and charges', () => {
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
    expect(
      mapStaffCharge({
        id: '1',
        name: 'Platform fee',
        amount: 1,
        currencyCode: 'VND',
      }),
    ).toMatchObject({ id: '1', name: 'Platform fee' });
  });

  it('maps savings products to the application contract', () => {
    expect(
      mapStaffSavingsProduct({
        id: '2',
        name: 'HD Bank Payment Account',
        shortName: 'HDBP',
        currencyCode: 'VND',
        active: true,
      }),
    ).toEqual({
      id: '2',
      name: 'HD Bank Payment Account',
      shortName: 'HDBP',
      currencyCode: 'VND',
      active: true,
    });
  });
});
