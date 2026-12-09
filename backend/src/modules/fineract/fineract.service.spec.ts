import { FineractService } from './fineract.service';
import { DevelopmentFineractClient } from '@integrations/development-adapters.service';

describe('FineractService client reconciliation', () => {
  const rawClient = {
    getClientById: jest.fn(),
    findClientByExternalId: jest.fn(),
    findClientByPhoneNumber: jest.fn(),
    createClient: jest.fn(),
    activateClient: jest.fn(),
  } as any;
  const mappings = {
    findOne: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn(),
    updateOne: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
  } as any;
  const users = {
    findOne: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn(),
  } as any;
  let service: FineractService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new FineractService(rawClient, mappings, users);
  });

  it('reuses a mapped core client', async () => {
    const client = { id: '42', externalId: 'u1' };
    mappings.exec.mockResolvedValue({ userId: 'u1', clientId: '42' });
    rawClient.getClientById.mockResolvedValue(client);
    await expect(service.findClient('u1')).resolves.toEqual(client);
    expect(rawClient.findClientByExternalId).not.toHaveBeenCalled();
  });

  it('repairs a missing or stale mapping from deterministic externalId', async () => {
    const client = { id: '43', externalId: 'u1' };
    mappings.exec.mockResolvedValue({ userId: 'u1', clientId: '42' });
    rawClient.getClientById.mockResolvedValue(null);
    rawClient.findClientByExternalId.mockResolvedValue(client);
    await expect(service.findClient('u1')).resolves.toEqual(client);
    expect(mappings.updateOne).toHaveBeenCalledWith(
      { userId: 'u1' },
      expect.objectContaining({
        $set: expect.objectContaining({ clientId: '43', externalId: 'u1' }),
      }),
      { upsert: true },
    );
  });

  it('returns null without creating a duplicate client when core has none', async () => {
    mappings.exec.mockResolvedValue(null);
    rawClient.findClientByExternalId.mockResolvedValue(null);
    await expect(service.findClient('u1')).resolves.toBeNull();
    expect(mappings.updateOne).not.toHaveBeenCalled();
  });

  it('provisions and persists one client when registration predates core provisioning', async () => {
    mappings.exec.mockResolvedValue(null);
    rawClient.findClientByExternalId.mockResolvedValue(null);
    rawClient.createClient.mockResolvedValue({
      id: '44',
      externalId: 'u1',
      status: 'PENDING',
    });
    rawClient.activateClient.mockResolvedValue({
      id: '44',
      externalId: 'u1',
      status: 'ACTIVE',
    });
    users.exec.mockResolvedValue({
      id: 'u1',
      fullName: 'Test User',
      phoneNumber: '+84000000000',
    });
    await expect(service.ensureClient('u1')).resolves.toMatchObject({
      id: '44',
      status: 'ACTIVE',
    });
    expect(rawClient.createClient).toHaveBeenCalledTimes(1);
    expect(mappings.updateOne).toHaveBeenCalledTimes(1);
  });

  it('coalesces concurrent resolution attempts for one borrower', async () => {
    mappings.exec.mockResolvedValue(null);
    rawClient.findClientByExternalId.mockResolvedValue(null);
    rawClient.findClientByPhoneNumber.mockResolvedValue(null);
    rawClient.createClient.mockResolvedValue({
      id: '45',
      externalId: 'u1',
      status: 'ACTIVE',
    });
    users.exec.mockResolvedValue({
      id: 'u1',
      fullName: 'Test User',
      phoneNumber: '+84000000001',
    });
    await Promise.all([service.findClient('u1'), service.findClient('u1')]);
    expect(rawClient.createClient).toHaveBeenCalledTimes(1);
  });
});

describe('FineractService development loan hydration', () => {
  it('hydrates a seeded MongoDB loan and supports schedule lookup and repayment', async () => {
    const devClient = new DevelopmentFineractClient();
    const mappings = {} as any;
    const loansFindOne = jest.fn().mockResolvedValue({
      id: 'loan_1',
      referenceCode: 'LNTEST001',
      fineractLoanId: 'sim-fin-loan_1',
      amount: '12000000',
      termMonths: 3,
      annualInterestRate: '18',
      acceptedInterestRatePerPeriod: '1.5',
      actualDisbursementDate: new Date('2025-01-01T00:00:00.000Z'),
      status: 'OVERDUE',
    });
    const paymentsToArray = jest.fn().mockResolvedValue([
      {
        id: 'pay_1',
        type: 'REPAYMENT',
        status: 'COMPLETED',
        installmentNumber: 1,
        amount: '4180000',
        principalAmount: '4000000',
        interestAmount: '180000',
        feeAmount: '0',
        penaltyAmount: '0',
        completedAt: new Date('2025-02-01T00:00:00.000Z'),
        idempotencyKey: 'pay_1',
      },
    ]);
    const paymentsCollection = {
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({ toArray: paymentsToArray }),
      }),
    };
    const users = {
      db: {
        collection: jest.fn((name: string) => {
          if (name === 'loans') return { findOne: loansFindOne };
          if (name === 'payments') return paymentsCollection;
          throw new Error(`Unexpected collection ${name}`);
        }),
      },
    } as any;
    const config = {
      get: jest.fn((key: string) =>
        key === 'integrations.fineractProvider' ? 'development' : undefined,
      ),
    } as any;

    const service = new FineractService(devClient, mappings, users, config);
    const hydrated: any = await service.getLoan('sim-fin-loan_1');

    expect(hydrated).not.toBeNull();
    expect(hydrated.id).toBe('sim-fin-loan_1');
    expect(hydrated.repaymentSchedule.periods).toHaveLength(3);
    expect(hydrated.repaymentSchedule.periods[0].complete).toBe(true);
    expect(hydrated.repaymentSchedule.periods[1].complete).toBe(false);
    expect(hydrated.summary.daysInArrears).toBeGreaterThan(0);

    const period2Due =
      hydrated.repaymentSchedule.periods[1].principalDue +
      hydrated.repaymentSchedule.periods[1].interestDue;
    const tx = await service.repayLoan('sim-fin-loan_1', {
      transactionDate: '2026-12-07',
      transactionAmount: period2Due,
      externalId: 'rep-2',
    });
    expect(tx.amount).toBe(period2Due);
  });
});
