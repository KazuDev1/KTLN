import {
  DevelopmentFineractClient,
  DevelopmentIdentityProviderClient,
} from './development-adapters.service';

describe('development integration adapters', () => {
  it('atomically rejects a second 22M debit from a 30M savings account', async () => {
    const fineract = new DevelopmentFineractClient();
    const client = await fineract.createClient({
      externalId: 'buyer-race',
      fullName: 'Buyer',
      phoneNumber: '+84399614018',
    });
    const account = await fineract.createSavingsAccount({
      clientId: client.id,
      productId: 'dev-hdbp-vnd',
    });
    await fineract.approveSavingsAccount(account.id);
    await fineract.activateSavingsAccount(account.id);
    const source = await fineract.getSavingsAccount(account.id);
    source!.availableBalance = 30_000_000;
    source!.balance = 30_000_000;
    const input = {
      amount: 22_000_000,
      fromClientId: client.id,
      fromSavingsAccountId: account.id,
      toClientId: 'dev-settlement-client',
      toSavingsAccountId: 'dev-settlement-savings',
      transactionDate: '2026-01-02',
    };
    const results = await Promise.allSettled([
      fineract.transferSavingsFunds({
        ...input,
        externalReference: 'purchase-1',
      }),
      fineract.transferSavingsFunds({
        ...input,
        externalReference: 'purchase-2',
      }),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      (await fineract.getSavingsAccount(account.id))!.availableBalance,
    ).toBe(8_000_000);
    expect(
      (await fineract.getSavingsAccount('dev-settlement-savings'))!
        .availableBalance,
    ).toBe(22_000_000);
  });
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
    expect(updatedSource?.availableBalance).toBe(2_999_900_000);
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

    await expect(fineract.listCharges()).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          amount: 1,
          name: 'P2P Platform Service Fee',
          currencyCode: 'VND',
        }),
        expect.objectContaining({
          id: '2',
          name: 'P2P Overdue Interest',
          currencyCode: 'VND',
          penalty: true,
        }),
      ]),
    );

    const schedule = await fineract.calculateLoanSchedule({
      charges: [{ amount: 1, chargeCalculationType: 2 }],
      expectedDisbursementDate: '2026-09-06',
      interestRatePerPeriod: 1.5,
      numberOfRepayments: 12,
      principal: 10_000_000,
      repaymentEvery: 1,
    });
    expect(schedule.periods).toHaveLength(12);
    expect(schedule.periods[1].principalDue).toBe(
      schedule.periods[0].principalDue,
    );
    expect(schedule.periods[1].totalDueForPeriod).toBeLessThan(
      schedule.periods[0].totalDueForPeriod,
    );
    expect(schedule.periods[0].interestDue).toBeGreaterThan(0);
    expect(schedule.periods[0].totalDueForPeriod).toBeGreaterThan(0);
    expect(schedule.totalInterestCharged).toBeGreaterThan(0);
    expect(schedule.totalFeeChargesCharged).toBe(100_000);
    expect(schedule.totalRepaymentExpected).toBe(
      10_000_000 + schedule.totalInterestCharged + 100_000,
    );
  });

  it('records the requested approval and disbursement dates in the development timeline', async () => {
    const fineract = new DevelopmentFineractClient();
    const created = await fineract.createLoan({
      externalId: 'loan-with-disbursement-date',
      principal: 1_000_000,
      numberOfRepayments: 1,
      repaymentEvery: 1,
      interestRatePerPeriod: 1,
      expectedDisbursementDate: '2026-12-09',
    });
    const loanId = String(created.loanId);
    await fineract.approveLoan(loanId, { approvedOnDate: '8 December 2026' });
    await fineract.disburseLoan(loanId, {
      actualDisbursementDate: '9 December 2026',
      transactionAmount: 1_000_000,
    });
    expect((await fineract.getLoan(loanId))?.timeline).toMatchObject({
      approvedOnDate: [2026, 12, 8],
      actualDisbursementDate: [2026, 12, 9],
    });
  });

  it('includes a confirmed overdue provider charge in the foreclosure penalty portion', async () => {
    const fineract = new DevelopmentFineractClient();
    const created = await fineract.createLoan({
      externalId: 'loan-with-overdue-penalty',
      principal: 1_000_000,
      numberOfRepayments: 1,
      repaymentEvery: 1,
      interestRatePerPeriod: 0,
      expectedDisbursementDate: '2025-12-01',
    });

    await fineract.createLoanCharge(String(created.loanId), {
      chargeId: '2',
      amount: 1_482,
      dueDate: '1 January 2026',
      externalId: 'overdue:loan-with-overdue-penalty:1:2026-01-04',
    });

    const quote = await fineract.getLoanForeclosureTemplate(
      String(created.loanId),
      { transactionDate: '1 March 2026' },
    );

    expect(quote.penaltyChargesPortion).toBe(1_482);
    expect(quote.amount).toBe(1_000_000 + 1_482);
  });

  it('bases partial-period interest on actual outstanding principal', async () => {
    const fineract = new DevelopmentFineractClient();
    const created = await fineract.createLoan({
      externalId: 'loan-with-actual-balance-accrual',
      principal: 10_000_000,
      numberOfRepayments: 12,
      repaymentEvery: 1,
      interestRatePerPeriod: 1.2,
      expectedDisbursementDate: '2026-08-23',
    });

    const quote = await fineract.getLoanForeclosureTemplate(
      String(created.loanId),
      { transactionDate: '30 September 2026' },
    );

    expect(quote.principalPortion).toBe(10_000_000);
    expect(quote.interestPortion).toBe(148_000);
    expect(quote.amount).toBe(10_148_000);
  });
});
