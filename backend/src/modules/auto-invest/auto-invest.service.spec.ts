import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { toDecimal128 } from '@common/utils/decimal.util';
import { AutoInvestService } from './auto-invest.service';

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

describe('AutoInvestService', () => {
  let configs: any;
  let executions: any;
  let budgetTransactions: any;
  let banking: any;
  let service: AutoInvestService;

  beforeEach(() => {
    configs = {
      exists: jest.fn().mockResolvedValue(false),
      findOne: jest.fn().mockReturnValue(query(null)),
      findOneAndUpdate: jest.fn(),
    };
    executions = { countDocuments: jest.fn().mockResolvedValue(0) };
    budgetTransactions = {
      create: jest.fn().mockResolvedValue({}),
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
    service = new AutoInvestService(
      configs,
      executions,
      budgetTransactions,
      banking,
    );
  });

  it('creates an active mandate with the full initial eligible budget', async () => {
    const created = { id: 'autocfg-1' };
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
    expect(update.$set.eligibleAmount.toString()).toBe('2500000.00');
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
      }),
    );

    await expect(
      service.topUp('investor-1', 500_000, 'topup-key-retry'),
    ).resolves.toBe(config);
    expect(configs.findOneAndUpdate).not.toHaveBeenCalled();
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
    const current = {
      activePrincipal: toDecimal128(5_000_000),
      configVersion: 3,
      eligibleAmount: toDecimal128(1_000_000),
      reservedAmount: toDecimal128(500_000),
    };
    configs.findOne.mockReturnValue(query(current));
    configs.findOneAndUpdate.mockReturnValue(query({ configVersion: 4 }));

    await service.update('investor-1', { ...validSetup, configVersion: 3 });

    const update = configs.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.activePrincipal).toBeUndefined();
    expect(update.$set.eligibleAmount).toBeUndefined();
    expect(update.$set.reservedAmount).toBeUndefined();
    expect(update.$inc).toEqual({ configVersion: 1, mandateVersion: 1 });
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

  it('rejects reducing total budget below active, reserved, and eligible money', async () => {
    configs.findOne.mockReturnValue(
      query({
        activePrincipal: toDecimal128(8_000_000),
        configVersion: 3,
        eligibleAmount: toDecimal128(1_000_000),
        reservedAmount: toDecimal128(500_000),
      }),
    );
    await expect(
      service.update('investor-1', {
        ...validSetup,
        configVersion: 3,
        totalBudget: 9_000_000,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
