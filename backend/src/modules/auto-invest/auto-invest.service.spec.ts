import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { toDecimal128 } from '@common/utils/decimal.util';
import {
  AutoInvestService,
  calculateEligibleAmountAfterConfigChange,
} from './auto-invest.service';

const validSetup = {
  autoReinvest: false,
  loanProductIds: [1],
  maxInterestRate: 18,
  minInterestRate: 10,
  perBorrowerLimit: 1_000_000,
  perLoanAmount: 500_000,
  riskLevels: ['LOW'] as ('LOW' | 'MEDIUM' | 'HIGH')[],
  smartOtp: '123456',
  termRanges: [{ maxMonths: 6, minMonths: 4 }],
  totalBudget: 10_000_000,
  transactionPin: '123456',
};

function query<T>(value: T) {
  return { exec: jest.fn().mockResolvedValue(value) };
}

function currentConfig(overrides: Record<string, unknown> = {}) {
  return {
    ...validSetup,
    id: 'autocfg-1',
    loanProductIds: [...validSetup.loanProductIds],
    maxInterestRate: toDecimal128(validSetup.maxInterestRate, 4),
    minInterestRate: toDecimal128(validSetup.minInterestRate, 4),
    perBorrowerLimit: toDecimal128(validSetup.perBorrowerLimit),
    perLoanAmount: toDecimal128(validSetup.perLoanAmount),
    riskLevels: [...validSetup.riskLevels],
    termRanges: [...validSetup.termRanges],
    totalBudget: toDecimal128(validSetup.totalBudget),
    ...overrides,
  };
}

describe('AutoInvestService', () => {
  let configs: any;
  let executions: any;
  let budgetTransactions: any;
  let banking: any;
  let configVersions: any;
  let service: AutoInvestService;

  beforeEach(() => {
    configs = {
      exists: jest.fn().mockResolvedValue(false),
      findOne: jest.fn().mockReturnValue(query(null)),
      findOneAndUpdate: jest.fn(),
    };
    executions = {
      countDocuments: jest.fn().mockResolvedValue(0),
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue(query([])),
        }),
      }),
    };
    budgetTransactions = {
      create: jest.fn().mockImplementation((input) =>
        Promise.resolve({
          id: 'autobtx-1',
          ...input,
        }),
      ),
      deleteOne: jest.fn().mockReturnValue(query(undefined)),
      findOne: jest.fn().mockReturnValue(query(null)),
      updateOne: jest.fn().mockReturnValue(query(undefined)),
    };
    banking = {
      listAccounts: jest.fn().mockResolvedValue({
        accounts: [
          {
            availableBalance: 100_000_000,
            id: 'savings-1',
            isDefault: true,
            status: 'ACTIVE',
          },
        ],
      }),
    };
    configVersions = {
      create: jest.fn().mockResolvedValue({ id: 'autocfgv-1' }),
      deleteOne: jest.fn().mockReturnValue(query({ deletedCount: 1 })),
      findOne: jest.fn().mockReturnValue(query(null)),
    };
    service = new AutoInvestService(
      configs,
      executions,
      budgetTransactions,
      banking,
      configVersions,
    );
  });

  it('creates an active mandate with the full initial eligible budget', async () => {
    const created = {
      id: 'autocfg-1',
      save: jest.fn().mockResolvedValue(undefined),
    };
    configs.findOneAndUpdate.mockReturnValue(query(created));

    await expect(service.setup('investor-1', validSetup)).resolves.toBe(
      created,
    );

    const update = configs.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.status).toBe('ACTIVE');
    expect(update.$set.totalBudget.toString()).toBe('10000000.00');
    expect(update.$set.eligibleAmount.toString()).toBe('10000000.00');
    expect(update.$set.mandateDocumentHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects setup when a configuration already exists', async () => {
    configs.findOne.mockReturnValue(
      query({
        activePrincipal: toDecimal128(0),
        loanProductIds: [1],
        mandateDocumentHash: 'a'.repeat(64),
        perBorrowerLimit: toDecimal128(1_000_000),
        perLoanAmount: toDecimal128(500_000),
        reservedAmount: toDecimal128(0),
        riskLevels: ['LOW'],
        signedAt: new Date(),
        status: 'ACTIVE',
        termRanges: [{ maxMonths: 6, minMonths: 4 }],
        totalBudget: toDecimal128(10_000_000),
      }),
    );
    await expect(
      service.setup('investor-1', validSetup),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects overlapping term ranges', async () => {
    await expect(
      service.setup('investor-1', {
        ...validSetup,
        termRanges: [
          { minMonths: 1, maxMonths: 6 },
          { minMonths: 6, maxMonths: 12 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a borrower limit below the per-loan amount', async () => {
    await expect(
      service.setup('investor-1', {
        ...validSetup,
        perBorrowerLimit: 400_000,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('limits top-up by remaining capacity minus eligible amount', async () => {
    const config = {
      activePrincipal: toDecimal128(7_500_000),
      eligibleAmount: toDecimal128(1_000_000),
      reservedAmount: toDecimal128(0),
      save: jest.fn().mockResolvedValue(undefined),
      totalBudget: toDecimal128(10_000_000),
    };
    configs.findOne.mockReturnValue(query(config));
    configs.findOneAndUpdate.mockReturnValue(query(config));

    await expect(
      service.topUp('investor-1', 1_600_000, 'topup-key-0001'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.topUp('investor-1', 1_500_000, 'topup-key-0002'),
    ).resolves.toBe(config);
    const update = configs.findOneAndUpdate.mock.calls[0][1];
    expect(update.$inc.eligibleAmount.toString()).toBe('1500000.00');
    expect(update.$addToSet.appliedTopUpTransactionIds).toBe('autobtx-1');
  });

  it('rejects top-up when Auto Invest is not configured', async () => {
    configs.findOne.mockReturnValue(query(null));
    await expect(
      service.topUp('investor-1', 100_000, 'topup-key-0003'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('does not apply the same top-up idempotency key twice', async () => {
    const config = {
      activePrincipal: toDecimal128(0),
      eligibleAmount: toDecimal128(1_000_000),
      reservedAmount: toDecimal128(0),
      totalBudget: toDecimal128(10_000_000),
    };
    configs.findOne.mockReturnValue(query(config));
    budgetTransactions.findOne.mockReturnValue(
      query({
        amount: toDecimal128(500_000),
        idempotencyKey: 'topup-key-retry',
        status: 'COMPLETED',
      }),
    );

    await expect(
      service.topUp('investor-1', 500_000, 'topup-key-retry'),
    ).resolves.toBe(config);
    expect(configs.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('resumes a processing top-up without applying it twice', async () => {
    const config = {
      activePrincipal: toDecimal128(0),
      eligibleAmount: toDecimal128(1_500_000),
      reservedAmount: toDecimal128(0),
      totalBudget: toDecimal128(10_000_000),
    };
    const transaction = {
      amount: toDecimal128(500_000),
      configId: 'autocfg-1',
      id: 'autobtx-processing',
      idempotencyKey: 'topup-key-processing',
      investorId: 'investor-1',
      status: 'PROCESSING',
    };
    configs.findOne.mockReturnValue(query(config));
    configs.findOneAndUpdate.mockReturnValue(query(null));
    budgetTransactions.findOne.mockReturnValue(query(transaction));
    configs.findOne
      .mockReturnValueOnce(query(config))
      .mockReturnValueOnce(query(config));

    await expect(
      service.topUp('investor-1', 500_000, 'topup-key-processing'),
    ).resolves.toBe(config);

    expect(configs.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        appliedTopUpTransactionIds: { $ne: 'autobtx-processing' },
      }),
      expect.any(Object),
      { returnDocument: 'after' },
    );
    expect(budgetTransactions.updateOne).toHaveBeenCalledWith(
      { id: 'autobtx-processing', status: 'PROCESSING' },
      { $set: { status: 'COMPLETED' } },
    );
  });

  it('rejects a top-up when unassigned wallet balance is insufficient', async () => {
    const config = {
      activePrincipal: toDecimal128(0),
      eligibleAmount: toDecimal128(1_000_000),
      reservedAmount: toDecimal128(0),
      totalBudget: toDecimal128(10_000_000),
    };
    configs.findOne.mockReturnValue(query(config));
    banking.listAccounts.mockResolvedValue({
      accounts: [
        {
          availableBalance: 1_200_000,
          id: 'savings-1',
          isDefault: true,
          status: 'ACTIVE',
        },
      ],
    });

    await expect(
      service.topUp('investor-1', 500_000, 'topup-key-wallet'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('updates criteria without resetting financial counters', async () => {
    const current = currentConfig({
      activePrincipal: toDecimal128(5_000_000),
      configVersion: 3,
      eligibleAmount: toDecimal128(1_000_000),
      reservedAmount: toDecimal128(500_000),
      totalBudget: toDecimal128(10_000_000),
    });
    configs.findOne.mockReturnValue(query(current));
    configs.findOneAndUpdate.mockReturnValue(query({ configVersion: 4 }));

    await service.update('investor-1', { ...validSetup, configVersion: 3 });

    const update = configs.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.activePrincipal).toBeUndefined();
    expect(update.$set.eligibleAmount).toBeUndefined();
    expect(update.$set.reservedAmount).toBeUndefined();
    expect(update.$inc).toEqual({ configVersion: 1 });
    expect(configVersions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        authorizationMethod: 'SESSION',
        changeType: 'RESTRICTION',
        signedAt: null,
      }),
    );
    expect(update.$set.currentSignedConfigVersionId).toBeUndefined();
  });

  it('rejects an outdated config version', async () => {
    configs.findOne.mockReturnValue(
      query({
        activePrincipal: toDecimal128(0),
        configVersion: 4,
        eligibleAmount: toDecimal128(0),
        reservedAmount: toDecimal128(0),
      }),
    );
    await expect(
      service.update('investor-1', { ...validSetup, configVersion: 3 }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it.each([
    ['a new loan product', { loanProductIds: [1, 2] }],
    ['a new risk level', { riskLevels: ['LOW', 'HIGH'] }],
    ['a lower minimum rate', { minInterestRate: 9 }],
    ['a higher maximum rate', { maxInterestRate: 19 }],
    [
      'an expanded term range',
      { termRanges: [{ minMonths: 3, maxMonths: 6 }] },
    ],
    ['automatic reinvestment', { autoReinvest: true }],
  ])('requires a new signature when enabling %s', async (_label, changes) => {
    configs.findOne.mockReturnValue(
      query({
        ...validSetup,
        configVersion: 3,
        maxInterestRate: toDecimal128(validSetup.maxInterestRate, 4),
        minInterestRate: toDecimal128(validSetup.minInterestRate, 4),
        perBorrowerLimit: toDecimal128(validSetup.perBorrowerLimit),
        perLoanAmount: toDecimal128(validSetup.perLoanAmount),
        sourceSavingsAccountId: 'savings-1',
        totalBudget: toDecimal128(validSetup.totalBudget),
      }),
    );

    await expect(
      service.requiresUpdateSignature('investor-1', {
        ...validSetup,
        configVersion: 3,
        sourceSavingsAccountId: 'savings-1',
        ...changes,
      } as any),
    ).resolves.toBe(true);
  });

  it('does not require a signature when only narrowing the mandate', async () => {
    configs.findOne.mockReturnValue(
      query({
        ...validSetup,
        autoReinvest: true,
        configVersion: 3,
        loanProductIds: [1, 2],
        maxInterestRate: toDecimal128(18, 4),
        minInterestRate: toDecimal128(10, 4),
        perBorrowerLimit: toDecimal128(1_000_000),
        perLoanAmount: toDecimal128(500_000),
        riskLevels: ['LOW', 'HIGH'],
        sourceSavingsAccountId: 'savings-1',
        termRanges: [{ minMonths: 3, maxMonths: 12 }],
        totalBudget: toDecimal128(10_000_000),
      }),
    );

    await expect(
      service.requiresUpdateSignature('investor-1', {
        ...validSetup,
        configVersion: 3,
        maxInterestRate: 17,
        minInterestRate: 11,
        sourceSavingsAccountId: 'savings-1',
        termRanges: [{ minMonths: 4, maxMonths: 6 }],
        totalBudget: 9_000_000,
      }),
    ).resolves.toBe(false);
  });

  it('does not require a new signature when restoring within the last signed mandate', async () => {
    const current = currentConfig({
      autoReinvest: false,
      configVersion: 3,
      currentConfigVersionId: 'autocfgv-3',
      currentSignedConfigVersionId: 'autocfgv-1',
      loanProductIds: [1],
      riskLevels: ['LOW'],
      totalBudget: toDecimal128(8_000_000),
    });
    configs.findOne.mockReturnValue(query(current));
    configVersions.findOne.mockReturnValue(
      query(
        currentConfig({
          autoReinvest: true,
          id: 'autocfgv-1',
          loanProductIds: [1, 2],
          riskLevels: ['LOW', 'MEDIUM'],
          totalBudget: toDecimal128(10_000_000),
        }),
      ),
    );

    await expect(
      service.requiresUpdateSignature('investor-1', {
        ...validSetup,
        autoReinvest: true,
        configVersion: 3,
        loanProductIds: [1, 2],
        riskLevels: ['LOW', 'MEDIUM'],
      }),
    ).resolves.toBe(false);
  });

  it('requires a new signature when exceeding the last signed mandate', async () => {
    const current = currentConfig({
      configVersion: 3,
      currentSignedConfigVersionId: 'autocfgv-1',
      totalBudget: toDecimal128(8_000_000),
    });
    configs.findOne.mockReturnValue(query(current));
    configVersions.findOne.mockReturnValue(
      query(currentConfig({ id: 'autocfgv-1' })),
    );

    await expect(
      service.requiresUpdateSignature('investor-1', {
        ...validSetup,
        configVersion: 3,
        totalBudget: 15_000_000,
      }),
    ).resolves.toBe(true);
  });

  it('allows reducing the budget below committed money and removes excess eligibility', async () => {
    const current: any = currentConfig({
      activePrincipal: toDecimal128(8_000_000),
      configVersion: 3,
      eligibleAmount: toDecimal128(1_000_000),
      id: 'autocfg-1',
      reservedAmount: toDecimal128(500_000),
      totalBudget: toDecimal128(10_000_000),
    });
    configs.findOne.mockReturnValue(query(current));
    configs.findOneAndUpdate.mockReturnValue(query({ configVersion: 4 }));

    await expect(
      service.update('investor-1', {
        ...validSetup,
        configVersion: 3,
        totalBudget: 8_000_000,
      }),
    ).resolves.toEqual(expect.objectContaining({ configVersion: 4 }));

    const [filter, update] = configs.findOneAndUpdate.mock.calls[0];
    expect(filter).toEqual(
      expect.objectContaining({
        activePrincipal: current.activePrincipal,
        eligibleAmount: current.eligibleAmount,
        reservedAmount: current.reservedAmount,
      }),
    );
    expect(update.$set.eligibleAmount.toString()).toBe('0.00');
    expect(update.$set.activePrincipal).toBeUndefined();
    expect(update.$set.reservedAmount).toBeUndefined();
  });

  it.each([
    ['off', true, false],
    ['on', false, true],
  ])(
    'keeps all financial counters when turning reinvestment %s',
    async (_label, currentAutoReinvest, nextAutoReinvest) => {
      const current = currentConfig({
        activePrincipal: toDecimal128(7_000_000),
        autoReinvest: currentAutoReinvest,
        configVersion: 3,
        eligibleAmount: toDecimal128(2_000_000),
        id: 'autocfg-1',
        reservedAmount: toDecimal128(1_000_000),
        totalBudget: toDecimal128(10_000_000),
      });
      configs.findOne.mockReturnValue(query(current));
      configs.findOneAndUpdate.mockReturnValue(query({ configVersion: 4 }));

      await service.update('investor-1', {
        ...validSetup,
        autoReinvest: nextAutoReinvest,
        configVersion: 3,
      });

      const update = configs.findOneAndUpdate.mock.calls[0][1];
      expect(update.$set.activePrincipal).toBeUndefined();
      expect(update.$set.eligibleAmount).toBeUndefined();
      expect(update.$set.reservedAmount).toBeUndefined();
    },
  );

  it('fills the available capacity after a signed budget increase', async () => {
    const current = currentConfig({
      activePrincipal: toDecimal128(8_000_000),
      autoReinvest: true,
      configVersion: 3,
      eligibleAmount: toDecimal128(1_000_000),
      id: 'autocfg-1',
      reservedAmount: toDecimal128(1_000_000),
      totalBudget: toDecimal128(10_000_000),
    });
    configs.findOne.mockReturnValue(query(current));
    configs.findOneAndUpdate.mockReturnValue(query({ configVersion: 4 }));

    await service.update('investor-1', {
      ...validSetup,
      configVersion: 3,
      totalBudget: 15_000_000,
    });

    const update = configs.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.eligibleAmount.toString()).toBe('6000000.00');
    expect(update.$set.activePrincipal).toBeUndefined();
    expect(update.$set.reservedAmount).toBeUndefined();
    expect(update.$set.currentSignedConfigVersionId).toBe('autocfgv-1');
    expect(update.$inc).toEqual({ configVersion: 1, mandateVersion: 1 });
    expect(configVersions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        authorizationMethod: 'PIN_SMART_OTP',
        changeType: 'MANDATE_EXPANSION',
        signedAt: expect.any(Date),
      }),
    );
  });

  it('reauthorizes all available capacity when signing a higher budget', async () => {
    const current = currentConfig({
      activePrincipal: toDecimal128(6_000_000),
      autoReinvest: false,
      configVersion: 3,
      eligibleAmount: toDecimal128(0),
      id: 'autocfg-1',
      reservedAmount: toDecimal128(0),
      totalBudget: toDecimal128(10_000_000),
    });
    configs.findOne.mockReturnValue(query(current));
    configs.findOneAndUpdate.mockReturnValue(query({ configVersion: 4 }));

    await service.update('investor-1', {
      ...validSetup,
      autoReinvest: true,
      configVersion: 3,
      totalBudget: 15_000_000,
    });

    const update = configs.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.eligibleAmount.toString()).toBe('9000000.00');
  });

  it('only adds the budget difference when increasing while reinvestment remains off', async () => {
    const current = currentConfig({
      activePrincipal: toDecimal128(6_000_000),
      autoReinvest: false,
      configVersion: 3,
      eligibleAmount: toDecimal128(0),
      id: 'autocfg-1',
      reservedAmount: toDecimal128(0),
      totalBudget: toDecimal128(10_000_000),
    });
    configs.findOne.mockReturnValue(query(current));
    configs.findOneAndUpdate.mockReturnValue(query({ configVersion: 4 }));

    await service.update('investor-1', {
      ...validSetup,
      autoReinvest: false,
      configVersion: 3,
      totalBudget: 15_000_000,
    });

    const update = configs.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.eligibleAmount.toString()).toBe('5000000.00');
  });

  it('waits for future repayments when only enabling reinvestment', async () => {
    const current = currentConfig({
      activePrincipal: toDecimal128(6_000_000),
      autoReinvest: false,
      configVersion: 3,
      eligibleAmount: toDecimal128(0),
      id: 'autocfg-1',
      reservedAmount: toDecimal128(0),
      totalBudget: toDecimal128(10_000_000),
    });
    configs.findOne.mockReturnValue(query(current));
    configs.findOneAndUpdate.mockReturnValue(query({ configVersion: 4 }));

    await service.update('investor-1', {
      ...validSetup,
      autoReinvest: true,
      configVersion: 3,
    });

    const update = configs.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.eligibleAmount).toBeUndefined();
  });

  it('allows per-loan and per-borrower limits below existing pending investments', async () => {
    const current = currentConfig({
      activePrincipal: toDecimal128(0),
      configVersion: 3,
      eligibleAmount: toDecimal128(9_500_000),
      id: 'autocfg-1',
      perBorrowerLimit: toDecimal128(1_000_000),
      perLoanAmount: toDecimal128(500_000),
      reservedAmount: toDecimal128(500_000),
      totalBudget: toDecimal128(10_000_000),
    });
    configs.findOne.mockReturnValue(query(current));
    configs.findOneAndUpdate.mockReturnValue(query({ configVersion: 4 }));
    executions.find.mockReturnValueOnce({
      select: jest.fn().mockReturnValue({
        lean: jest
          .fn()
          .mockReturnValue(query([{ amount: toDecimal128(500_000) }])),
      }),
    });

    await expect(
      service.update('investor-1', {
        ...validSetup,
        configVersion: 3,
        perBorrowerLimit: 100_000,
        perLoanAmount: 100_000,
      }),
    ).resolves.toEqual(expect.objectContaining({ configVersion: 4 }));
  });
});

describe('calculateEligibleAmountAfterConfigChange', () => {
  it.each([
    ['increase: off -> off', 0, false, 15_000_000, 5_000_000],
    ['increase: off -> on', 0, true, 15_000_000, 8_000_000],
    ['increase: on -> on', 3_000_000, true, 15_000_000, 8_000_000],
    ['increase: on -> off', 3_000_000, false, 15_000_000, 8_000_000],
    ['decrease: off -> off', 0, false, 8_000_000, 0],
    ['decrease: off -> on', 0, true, 8_000_000, 0],
    ['decrease: on -> on', 3_000_000, true, 8_000_000, 1_000_000],
    ['decrease: on -> off', 3_000_000, false, 8_000_000, 1_000_000],
    ['unchanged: off -> off', 0, false, 10_000_000, 0],
    ['unchanged: off -> on', 0, true, 10_000_000, 0],
    ['unchanged: on -> on', 3_000_000, true, 10_000_000, 3_000_000],
    ['unchanged: on -> off', 3_000_000, false, 10_000_000, 3_000_000],
  ])(
    '%s',
    (
      _scenario,
      currentEligibleAmount,
      nextAutoReinvest,
      nextTotalBudget,
      expected,
    ) => {
      expect(
        calculateEligibleAmountAfterConfigChange({
          activePrincipal: 6_000_000,
          currentEligibleAmount,
          currentTotalBudget: 10_000_000,
          nextAutoReinvest,
          nextTotalBudget,
          reservedAmount: 1_000_000,
        }),
      ).toBe(expected);
    },
  );

  it('sets eligibility to zero when the reduced budget is below committed money', () => {
    expect(
      calculateEligibleAmountAfterConfigChange({
        activePrincipal: 7_000_000,
        currentEligibleAmount: 2_000_000,
        currentTotalBudget: 10_000_000,
        nextAutoReinvest: true,
        nextTotalBudget: 5_000_000,
        reservedAmount: 1_000_000,
      }),
    ).toBe(0);
  });
});
