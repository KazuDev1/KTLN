import { EkycService } from './ekyc.service';

describe('EkycService.liveness', () => {
  it('clears a previous face-verification success before a provider network error', async () => {
    const profiles = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ id: 'profile-1' }),
      }),
      updateOne: jest.fn().mockResolvedValue({}),
    };
    const sessions = {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest
            .fn()
            .mockResolvedValue([
              { id: 'session-1' },
              { id: 'previous-session' },
            ]),
        }),
      }),
      findOne: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({
            id: 'session-1',
            profileId: 'profile-1',
            providerSessionId: 'provider-1',
          }),
        }),
      }),
    };
    const documents = {
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([
            {
              sessionId: 'previous-session',
              side: 'FRONT',
              storageReference: 'front-object',
            },
            {
              sessionId: 'session-1',
              side: 'SELFIE',
              storageReference: 'selfie-object',
            },
          ]),
        }),
      }),
      updateOne: jest.fn().mockResolvedValue({}),
    };
    const provider = {
      submitLiveness: jest
        .fn()
        .mockRejectedValue(new Error('NETWORK_REQUEST_FAILED')),
    };
    const storage = {
      uploadEkycImage: jest.fn().mockResolvedValue({
        checksum: 'checksum',
        contentType: 'image/jpeg',
        fileSize: 12,
        objectKey: 'selfie-object',
      }),
    };
    const service = new EkycService(
      {} as never,
      {} as never,
      {} as never,
      profiles as never,
      sessions as never,
      documents as never,
      {} as never,
      {} as never,
      provider as never,
      storage as never,
      {} as never,
    );

    await expect(
      service.liveness('user-1', [1, 2, 3].map((index) => ({ originalname: `selfie-${index}.jpg` })) as never),
    ).rejects.toThrow('NETWORK_REQUEST_FAILED');

    expect(storage.uploadEkycImage).toHaveBeenCalledTimes(3);
    expect(provider.submitLiveness).toHaveBeenCalledWith(expect.objectContaining({ selfieReferences: ['selfie-object', 'selfie-object', 'selfie-object'] }));
    expect(profiles.updateOne).toHaveBeenCalledWith(
      { id: 'profile-1' },
      { $set: { livenessResult: false } },
    );
    expect(documents.find).toHaveBeenCalledWith({
      sessionId: { $in: ['session-1', 'previous-session'] },
    });
  });
});
