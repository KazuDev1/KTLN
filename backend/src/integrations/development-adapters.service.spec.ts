import {
  DevelopmentFineractClient,
  DevelopmentIdentityProviderClient,
} from './development-adapters.service';

describe('development integration adapters', () => {
  it('reuses identity and Fineract records for retry-safe requests', async () => {
    const identity = new DevelopmentIdentityProviderClient();
    const firstIdentity = await identity.createUser({
      fullName: 'Nguyen Van A',
      password: 'not-stored',
      phoneNumber: '+84399614016',
      roles: ['BORROWER'],
    });
    const secondIdentity = await identity.createUser({
      fullName: 'Nguyen Van A',
      password: 'not-stored',
      phoneNumber: '+84399614016',
      roles: ['BORROWER'],
    });
    expect(secondIdentity.id).toBe(firstIdentity.id);

    const fineract = new DevelopmentFineractClient();
    const firstClient = await fineract.createClient({
      externalId: 'user-1',
      fullName: 'Nguyen Van A',
      phoneNumber: '+84399614016',
    });
    const secondClient = await fineract.createClient({
      externalId: 'user-1',
      fullName: 'Nguyen Van A',
      phoneNumber: '+84399614016',
    });
    expect(secondClient.id).toBe(firstClient.id);
  });

  it('moves savings balances and returns the same result for an idempotent retry', async () => {
    const fineract = new DevelopmentFineractClient();
    const client = await fineract.createClient({
      externalId: 'investor-1',
      fullName: 'Nguyen Van B',
      phoneNumber: '+84399614017',
    });
    const account = await fineract.createSavingsAccount({
      clientId: client.id,
      productId: 'dev-hdbp-vnd',
    });
    await fineract.approveSavingsAccount(account.id);
    await fineract.activateSavingsAccount(account.id);
    const settlement = await fineract.getSavingsAccount(
      'dev-settlement-savings',
    );
    expect(settlement?.availableBalance).toBe(0);

    const input = {
      amount: 100_000,
      externalReference: 'movement-investment-1',
      fromClientId: client.id,
      fromSavingsAccountId: account.id,
      toClientId: 'dev-settlement-client',
      toSavingsAccountId: 'dev-settlement-savings',
      transactionDate: '2026-09-06',
    };
    const first = await fineract.transferSavingsFunds(input);
    const second = await fineract.transferSavingsFunds(input);
    const updatedSource = await fineract.getSavingsAccount(account.id);
    const updatedSettlement = await fineract.getSavingsAccount(
      'dev-settlement-savings',
    );

    expect(second).toEqual(first);
    expect(updatedSource?.availableBalance).toBe(99_900_000);
    expect(updatedSettlement?.availableBalance).toBe(100_000);
  });

  it('exposes the five DEV loan products with a 1% Fineract fee', async () => {
    const fineract = new DevelopmentFineractClient();

    const products = await fineract.listLoanProducts();
    expect(products.map((product) => product.shortName)).toEqual([
      'P2PC',
      'P2PS',
      'P2PH',
      'P2PA',
      'P2PB',
    ]);
    expect(products).toHaveLength(5);
    for (const product of products) {
      expect(product.charges).toEqual([
        expect.objectContaining({
          amount: 1,
          chargeCalculationType: expect.objectContaining({
            code: 'chargeCalculationType.percent.of.amount',
          }),
          chargeTimeType: expect.objectContaining({
            code: 'chargeTimeType.disbursement',
          }),
          name: 'P2P Platform Service Fee',
        }),
      ]);
    }

    await expect(fineract.listCharges()).resolves.toEqual([
      expect.objectContaining({
        amount: 1,
        name: 'P2P Platform Service Fee',
        currencyCode: 'VND',
      }),
    ]);

    const schedule = await fineract.calculateLoanSchedule({
      charges: [{ amount: 1, chargeCalculationType: 2 }],
      expectedDisbursementDate: '2026-09-06',
      interestRatePerPeriod: 1.5,
      numberOfRepayments: 12,
      principal: 10_000_000,
      repaymentEvery: 1,
    });
    expect(schedule.periods).toHaveLength(12);
    expect(schedule.periods[0].interestDue).toBeGreaterThan(0);
    expect(schedule.periods[0].totalDueForPeriod).toBeGreaterThan(0);
    expect(schedule.totalInterestCharged).toBeGreaterThan(0);
    expect(schedule.totalFeeChargesCharged).toBe(100_000);
    expect(schedule.totalRepaymentExpected).toBe(
      10_000_000 + schedule.totalInterestCharged + 100_000,
    );
  });
});
