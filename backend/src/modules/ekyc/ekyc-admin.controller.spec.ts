import { EkycAdminController } from './ekyc-admin.controller';
import { EkycService } from './ekyc.service';

describe('legacy user eKYC route resolution', () => {
  it('resolves user ID to the distinct profile ID', async () => {
    const adminDetailForUser = jest
      .fn()
      .mockResolvedValue({ id: 'profile-456' });
    const controller = new EkycAdminController({
      adminDetailForUser,
    } as unknown as EkycService);
    await expect(controller.resolveUserReview('user-123')).resolves.toEqual({
      profileId: 'profile-456',
    });
    expect(adminDetailForUser).toHaveBeenCalledWith('user-123');
  });
  it('reports no profile without substituting the user ID', async () => {
    const controller = new EkycAdminController({
      adminDetailForUser: jest.fn().mockResolvedValue(null),
    } as unknown as EkycService);
    await expect(controller.resolveUserReview('user-123')).resolves.toEqual({
      profileId: null,
    });
  });
});
