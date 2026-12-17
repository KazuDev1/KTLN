import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { toDecimal128 } from '@common/utils/decimal.util';
import { releaseAutoInvestRefundExposure } from './auto-invest-refund-exposure';
import { AutoInvestService } from './auto-invest.service';

const validSetup = {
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
    mandateCode: 'AUT-1',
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
  let banking: any;
  let configVersions: any;
  let users: any;
  let smartOtpCredentials: any;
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
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            lean: jest.fn().mockReturnValue(query([])),
          }),
        }),
      }),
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
    users = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue(
          query({
            ekycStatus: 'APPROVED',
            id: 'investor-1',
            transactionPinHash: 'hashed-pin',
          }),
        ),
      }),
    };
    smartOtpCredentials = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue(query({ status: 'ACTIVE' })),
      }),
    };
    service = new AutoInvestService(
      configs,
      executions,
      banking,
      configVersions,
      users,
      smartOtpCredentials,
    );
  });

  it('creates an active mandate with totalBudget and verification reference', async () => {
    const created = {
      id: 'autocfg-1',
      save: jest.fn().mockResolvedValue(undefined),
    };
    configs.findOneAndUpdate.mockReturnValue(query(created));

    await expect(
      service.setup('investor-1', validSetup, 'otp-ref-1'),
    ).resolves.toBe(created);

    const update = configs.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.status).toBe('ACTIVE');
    expect(update.$set.totalBudget.toString()).toBe('10000000.00');
    expect(update.$set.sourceSavingsAccountId).toBe('savings-1');
    expect(update.$set.smartOtpVerificationReference).toBe('otp-ref-1');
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

  it('allows re-setup after cancellation while preserving activePrincipal floor', async () => {
    configs.findOne.mockReturnValue(
      query({
        activePrincipal: toDecimal128(3_000_000),
        configVersion: 2,
        mandateCode: 'AUT-OLD',
        mandateVersion: 1,
        reservedAmount: toDecimal128(0),
        status: 'CANCELLED',
      }),
    );
    const reactivated = {
      id: 'autocfg-1',
      save: jest.fn().mockResolvedValue(undefined),
    };
    configs.findOneAndUpdate.mockReturnValue(query(reactivated));

    await expect(
      service.setup('investor-1', { ...validSetup, totalBudget: 2_000_000 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.setup('investor-1', validSetup, 'otp-ref-2'),
    ).resolves.toBe(reactivated);
    const update = configs.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.mandateCode).not.toBe('AUT-OLD');
    expect(update.$set.status).toBe('ACTIVE');
  });

  it('rejects validateForSigning when eKYC is not approved or wallet is missing', async () => {
    users.findOne.mockReturnValueOnce({
      select: jest.fn().mockReturnValue(
        query({
          ekycStatus: 'PENDING',
          id: 'investor-1',
          transactionPinHash: 'hashed-pin',
        }),
      ),
    });
    await expect(
      service.validateForSigning('investor-1', validSetup),
    ).rejects.toThrow();

    banking.listAccounts.mockResolvedValueOnce({ accounts: [] });
    await expect(
      service.validateForSigning('investor-1', validSetup),
    ).rejects.toBeInstanceOf(BadRequestException);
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

  it('updates criteria without resetting financial counters', async () => {
    const current = currentConfig({
      activePrincipal: toDecimal128(5_000_000),
      configVersion: 3,
      reservedAmount: toDecimal128(500_000),
      totalBudget: toDecimal128(10_000_000),
    });
    configs.findOne.mockReturnValue(query(current));
    configs.findOneAndUpdate.mockReturnValue(query({ configVersion: 4 }));

    await service.update('investor-1', { ...validSetup, configVersion: 3 });

    const update = configs.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.activePrincipal).toBeUndefined();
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
        reservedAmount: toDecimal128(0),
        status: 'ACTIVE',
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
        status: 'ACTIVE',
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
        configVersion: 3,
        loanProductIds: [1, 2],
        maxInterestRate: toDecimal128(18, 4),
        minInterestRate: toDecimal128(10, 4),
        perBorrowerLimit: toDecimal128(1_000_000),
        perLoanAmount: toDecimal128(500_000),
        riskLevels: ['LOW', 'HIGH'],
        sourceSavingsAccountId: 'savings-1',
        status: 'ACTIVE',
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

  it('does not require a signature when restoring within the last signed mandate', async () => {
    const current = currentConfig({
      configVersion: 3,
      currentConfigVersionId: 'autocfgv-3',
      currentSignedConfigVersionId: 'autocfgv-1',
      loanProductIds: [1],
      riskLevels: ['LOW'],
      status: 'ACTIVE',
      totalBudget: toDecimal128(8_000_000),
    });
    configs.findOne.mockReturnValue(query(current));
    configVersions.findOne.mockReturnValue(
      query(
        currentConfig({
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
      status: 'ACTIVE',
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

  it('rejects reducing totalBudget below committed activePrincipal + reservedAmount', async () => {
    const current: any = currentConfig({
      activePrincipal: toDecimal128(8_000_000),
      configVersion: 3,
      id: 'autocfg-1',
      reservedAmount: toDecimal128(500_000),
      status: 'ACTIVE',
      totalBudget: toDecimal128(10_000_000),
    });
    configs.findOne.mockReturnValue(query(current));

    await expect(
      service.update('investor-1', {
        ...validSetup,
        configVersion: 3,
        totalBudget: 8_000_000,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('records a signed expansion when increasing totalBudget', async () => {
    const current = currentConfig({
      activePrincipal: toDecimal128(8_000_000),
      configVersion: 3,
      id: 'autocfg-1',
      reservedAmount: toDecimal128(1_000_000),
      status: 'ACTIVE',
      totalBudget: toDecimal128(10_000_000),
    });
    configs.findOne.mockReturnValue(query(current));
    configs.findOneAndUpdate.mockReturnValue(query({ configVersion: 4 }));

    await service.update(
      'investor-1',
      {
        ...validSetup,
        configVersion: 3,
        totalBudget: 15_000_000,
      },
      'otp-ref-exp',
    );

    const update = configs.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.currentSignedConfigVersionId).toBe('autocfgv-1');
    expect(update.$set.smartOtpVerificationReference).toBe('otp-ref-exp');
    expect(update.$inc).toEqual({ configVersion: 1, mandateVersion: 1 });
    expect(configVersions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        authorizationMethod: 'PIN_SMART_OTP',
        changeType: 'MANDATE_EXPANSION',
        signedAt: expect.any(Date),
        smartOtpVerificationReference: 'otp-ref-exp',
      }),
    );
  });

  it('cancels an active mandate when no reservation is in progress', async () => {
    configs.findOne.mockReturnValue(
      query({ id: 'autocfg-1', status: 'ACTIVE' }),
    );
    configs.findOneAndUpdate.mockReturnValue(
      query({ id: 'autocfg-1', status: 'CANCELLED' }),
    );

    await expect(service.cancel('investor-1')).resolves.toEqual({
      id: 'autocfg-1',
      status: 'CANCELLED',
    });

    configs.findOneAndUpdate.mockReturnValue(query(null));
    await expect(service.cancel('investor-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('returns null from get() when configuration is cancelled', async () => {
    configs.findOne.mockReturnValue(
      query(currentConfig({ status: 'CANCELLED', signedAt: new Date() })),
    );
    await expect(service.get('investor-1')).resolves.toBeNull();
  });
});

describe('releaseAutoInvestRefundExposure', () => {
  it('decrements activePrincipal once per refunded Auto-Invest position', async () => {
    const configDoc = {
      activePrincipal: toDecimal128(3_000_000),
      id: 'autocfg-1',
      refundExposureAppliedKeys: [] as string[],
    };
    const configsModel = {
      findOne: jest.fn().mockReturnValue(query(configDoc)),
      updateOne: jest.fn().mockImplementation((_filter, update) => {
        configDoc.activePrincipal = update.$set.activePrincipal;
        configDoc.refundExposureAppliedKeys.push(
          update.$addToSet.refundExposureAppliedKeys,
        );
        return query({ modifiedCount: 1 });
      }),
    };

    const investment = {
      amount: toDecimal128(1_000_000),
      autoInvestConfigId: 'autocfg-1',
      id: 'inv-1',
    };
    await releaseAutoInvestRefundExposure(configsModel as any, investment);
    await releaseAutoInvestRefundExposure(configsModel as any, investment);

    expect(configDoc.activePrincipal.toString()).toBe('2000000.00');
    expect(configsModel.updateOne).toHaveBeenCalledTimes(1);
  });
});
