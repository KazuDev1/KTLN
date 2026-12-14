import { EkycService } from './ekyc.service';

describe('EkycService verified DOB projection', () => {
  const reviewer = {
    id: 'staff-1',
    actorType: 'STAFF' as const,
    roles: ['EMPLOYEE'],
    permissions: ['USER_READ', 'EKYC_DECIDE'],
  };
  function serviceFor(profile: Record<string, unknown>) {
    const users = { updateOne: jest.fn().mockResolvedValue({}) };
    const profiles = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(profile),
          }),
        }),
      }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(profile),
      }),
    };
    const auditLogs = { create: jest.fn().mockResolvedValue({}) };
    const notifications = { create: jest.fn().mockResolvedValue({}) };
    const service = new EkycService(
      {} as never,
      {} as never,
      users as never,
      profiles as never,
      {} as never,
      {} as never,
      auditLogs as never,
      {} as never,
      {} as never,
      notifications as never,
    );
    return { auditLogs, notifications, profiles, service, users };
  }

  it('projects a valid approved eKYC DOB to the canonical User record', async () => {
    const { auditLogs, service, users } = serviceFor({
      dateOfBirth: new Date('1990-05-12T17:45:00.000Z'),
      id: 'profile-1',
      status: 'APPROVED',
      userId: 'user-1',
      version: 2,
    });

    await expect(
      service.decide('profile-1', reviewer, {
        action: 'APPROVE',
        reason: 'Verified documents',
      }),
    ).resolves.toEqual({ status: 'APPROVED', version: 2 });

    expect(users.updateOne).toHaveBeenNthCalledWith(
      1,
      { id: 'user-1' },
      { $set: { ekycStatus: 'APPROVED' } },
    );
    expect(users.updateOne).toHaveBeenNthCalledWith(
      2,
      { id: 'user-1' },
      { $set: { dateOfBirth: new Date('1990-05-12T00:00:00.000Z') } },
    );
    expect(auditLogs.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'EKYC_VERIFIED_DOB_SYNCHRONIZED' }),
    );
  });

  it('does not project DOB for an unapproved eKYC decision', async () => {
    const { service, users } = serviceFor({
      dateOfBirth: new Date('1990-05-12T00:00:00.000Z'),
      id: 'profile-1',
      status: 'REJECTED',
      userId: 'user-1',
      version: 2,
    });

    await service.decide('profile-1', reviewer, {
      action: 'REJECT',
      reason: 'Documents do not match',
    });

    expect(users.updateOne).toHaveBeenCalledTimes(1);
    expect(users.updateOne).toHaveBeenCalledWith(
      { id: 'user-1' },
      { $set: { ekycStatus: 'REJECTED' } },
    );
  });

  it('records a durable failure audit when the approved DOB projection cannot persist', async () => {
    const { auditLogs, service, users } = serviceFor({
      dateOfBirth: new Date('1990-05-12T00:00:00.000Z'),
      id: 'profile-1',
      status: 'APPROVED',
      userId: 'user-1',
      version: 2,
    });
    users.updateOne
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('database unavailable'));

    await expect(
      service.decide('profile-1', reviewer, {
        action: 'APPROVE',
        reason: 'Verified documents',
      }),
    ).resolves.toEqual({ status: 'APPROVED', version: 2 });

    expect(auditLogs.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'EKYC_VERIFIED_DOB_SYNC_FAILED',
        result: 'FAILURE',
      }),
    );
  });

  it('retries an approved projection before a later AI assessment when User DOB is absent', async () => {
    const { profiles, service, users } = serviceFor({
      dateOfBirth: new Date('1990-05-12T00:00:00.000Z'),
      id: 'profile-1',
      status: 'APPROVED',
      userId: 'user-1',
    });

    await expect(
      service.ensureApprovedDateOfBirthProjection('user-1'),
    ).resolves.toBe(true);

    expect(profiles.findOne).toHaveBeenCalledWith({
      userId: 'user-1',
      status: 'APPROVED',
    });
    expect(users.updateOne).toHaveBeenCalledWith(
      { id: 'user-1' },
      { $set: { dateOfBirth: new Date('1990-05-12T00:00:00.000Z') } },
    );
  });
});
