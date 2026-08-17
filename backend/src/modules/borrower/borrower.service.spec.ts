import { BorrowerService } from './borrower.service';

describe('BorrowerService risk profile updates', () => {
  it('persists only the three borrower-owned AI inputs without changing credit-score fields', async () => {
    const profile = { id: 'profile-1' };
    const profiles = {
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(profile),
      }),
    };
    const service = new BorrowerService(profiles as never, {} as never);

    await expect(
      service.updateProfile('user-1', {
        employmentLengthYears: 4,
        // Accepted during compatibility rollout but intentionally ignored.
        creditHistoryLengthYears: 6,
        hasPriorDefault: false,
        homeOwnership: 'RENT',
        monthlyIncome: 15_000_000,
      }),
    ).resolves.toBe(profile);

    const update = profiles.findOneAndUpdate.mock.calls[0][1].$set;
    expect(update).toMatchObject({
      employmentLengthYears: 4,
      homeOwnership: 'RENT',
    });
    expect(Number(update.monthlyIncome.toString())).toBe(15_000_000);
    expect(update).not.toHaveProperty('creditScore');
    expect(update).not.toHaveProperty('creditLimit');
    expect(update).not.toHaveProperty('hasPriorDefault');
    expect(update).not.toHaveProperty('creditHistoryLengthYears');
  });

  it('keeps omitted risk fields untouched during a partial PATCH', async () => {
    const profiles = {
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ id: 'profile-1' }),
      }),
    };
    const service = new BorrowerService(profiles as never, {} as never);

    await service.updateProfile('user-1', { monthlyIncome: 20_000_000 });

    expect(profiles.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: 'user-1' },
      { $set: expect.objectContaining({ monthlyIncome: expect.anything() }) },
      { returnDocument: 'after', runValidators: true },
    );
    const update = profiles.findOneAndUpdate.mock.calls[0][1].$set;
    expect(update).not.toHaveProperty('homeOwnership');
    expect(update).not.toHaveProperty('employmentLengthYears');
    expect(update).not.toHaveProperty('hasPriorDefault');
    expect(update).not.toHaveProperty('creditHistoryLengthYears');
  });
});
