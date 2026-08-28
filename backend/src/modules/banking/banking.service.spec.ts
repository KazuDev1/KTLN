import { BankingService } from './banking.service';
import { SIMULATED_BANK } from './constants/banking.constants';

describe('BankingService simulated account linking', () => {
  const fineract = {
    findClient: jest.fn(),
    listSavingsProducts: jest.fn(),
    findSavingsAccount: jest.fn(),
    createSavingsAccount: jest.fn(),
    approveSavingsAccount: jest.fn(),
    activateSavingsAccount: jest.fn(),
    getSavingsAccount: jest.fn(),
  } as any;
  const mappings = {
    findOne: jest.fn(),
    find: jest.fn(),
    findOneAndUpdate: jest.fn(),
  } as any;

  beforeEach(() => {
    jest.clearAllMocks();
    fineract.findClient.mockResolvedValue({ id: 'client-1', status: 'ACTIVE' });
    fineract.listSavingsProducts.mockResolvedValue([
      {
        id: 'legacy',
        name: 'Passbook Savings',
        shortName: 'PBSV',
        currencyCode: 'USD',
      },
      {
        id: 'hdbp-1',
        name: 'HD Bank Payment Account',
        shortName: 'HDBP',
        currencyCode: 'VND',
      },
    ]);
    mappings.findOne.mockReturnValue({
      lean: () => ({ exec: jest.fn().mockResolvedValue(null) }),
    });
    let reads = 0;
    fineract.getSavingsAccount.mockImplementation(async (id: string) =>
      id === 'savings-1'
        ? {
            id: 'savings-1',
            productId: 'hdbp-1',
            clientId: 'client-1',
            accountNo: '0000001',
            currencyCode: 'VND',
            status: reads++ < 2 ? 'SUBMITTED_AND_PENDING_APPROVAL' : 'ACTIVE',
            active: reads > 2,
            availableBalance: 0,
          }
        : null,
    );
    fineract.findSavingsAccount.mockResolvedValue(null);
    fineract.createSavingsAccount.mockResolvedValue({
      id: 'savings-1',
      productId: 'hdbp-1',
    });
    fineract.approveSavingsAccount.mockResolvedValue({
      id: 'savings-1',
      productId: 'hdbp-1',
      status: 'APPROVED',
    });
    fineract.activateSavingsAccount.mockResolvedValue({
      id: 'savings-1',
      productId: 'hdbp-1',
      status: 'ACTIVE',
      active: true,
    });
    mappings.findOneAndUpdate.mockReturnValue({
      lean: () => ({
        exec: jest.fn().mockResolvedValue({
          fineractSavingsAccountId: 'savings-1',
          bankCode: SIMULATED_BANK.code,
          bankName: 'HD Bank',
          currency: 'VND',
          isDefault: true,
          status: 'ACTIVE',
        }),
      }),
    });
  });

  it('resolves HDBP rather than the first savings product and activates the account', async () => {
    const service = new BankingService(fineract, mappings);
    const result = await service.link('user-1', SIMULATED_BANK.code);
    expect(fineract.findSavingsAccount).toHaveBeenCalledWith(
      'client-1',
      'hdbp-1',
    );
    expect(fineract.createSavingsAccount).toHaveBeenCalledWith({
      clientId: 'client-1',
      productId: 'hdbp-1',
    });
    expect(fineract.approveSavingsAccount).toHaveBeenCalledWith('savings-1');
    expect(fineract.activateSavingsAccount).toHaveBeenCalledWith('savings-1');
    expect(result).toMatchObject({
      bankCode: 'HDB_SIM',
      currency: 'VND',
      status: 'ACTIVE',
    });
  });

  it('keeps the canonical short name within Fineract limits', () => {
    expect(SIMULATED_BANK.productShortName).toBe('HDBP');
    expect(SIMULATED_BANK.productShortName.length).toBeLessThanOrEqual(4);
  });

  it('coalesces concurrent link attempts', async () => {
    const service = new BankingService(fineract, mappings);
    const [first, second] = await Promise.all([
      service.link('user-1', SIMULATED_BANK.code),
      service.link('user-1', SIMULATED_BANK.code),
    ]);
    expect(first.id).toBe(second.id);
    expect(fineract.createSavingsAccount).toHaveBeenCalledTimes(1);
  });

  it('does not reuse the legacy Passbook/USD account', async () => {
    const service = new BankingService(fineract, mappings);
    await service.link('user-1', SIMULATED_BANK.code);
    expect(fineract.findSavingsAccount).not.toHaveBeenCalledWith(
      'client-1',
      'legacy',
    );
  });

  it('reconciles a Core account created before the mapping write', async () => {
    fineract.findSavingsAccount.mockResolvedValue({
      id: 'savings-1',
      productId: 'hdbp-1',
      clientId: 'client-1',
      status: 'ACTIVE',
      active: true,
      accountNo: '0000001',
      currencyCode: 'VND',
    });
    fineract.getSavingsAccount.mockResolvedValue({
      id: 'savings-1',
      productId: 'hdbp-1',
      clientId: 'client-1',
      status: 'ACTIVE',
      active: true,
      accountNo: '0000001',
      currencyCode: 'VND',
    });
    const service = new BankingService(fineract, mappings);
    await service.link('user-1', SIMULATED_BANK.code);
    expect(fineract.createSavingsAccount).not.toHaveBeenCalled();
    expect(mappings.findOneAndUpdate).toHaveBeenCalled();
  });

  it('repairs a stale Mongo mapping after the Core account was reset', async () => {
    mappings.findOne.mockReturnValue({
      lean: () => ({
        exec: jest.fn().mockResolvedValue({
          userId: 'user-1',
          bankCode: SIMULATED_BANK.code,
          fineractSavingsAccountId: 'stale',
        }),
      }),
    });
    fineract.getSavingsAccount.mockResolvedValue(null);
    fineract.findSavingsAccount.mockResolvedValue({
      id: 'savings-1',
      productId: 'hdbp-1',
      clientId: 'client-1',
      status: 'ACTIVE',
      active: true,
      accountNo: '0000001',
      currencyCode: 'VND',
    });
    const service = new BankingService(fineract, mappings);
    await service.link('user-1', SIMULATED_BANK.code);
    expect(fineract.createSavingsAccount).not.toHaveBeenCalled();
    expect(fineract.findSavingsAccount).toHaveBeenCalledWith(
      'client-1',
      'hdbp-1',
    );
  });
});
