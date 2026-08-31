import { FineractService } from './fineract.service';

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
