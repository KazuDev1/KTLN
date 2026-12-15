import { createTestService } from '@common/service-test.fixture';
import { Permission } from '@common/constants/permission.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { EkycService } from '@modules/ekyc/ekyc.service';
import { createLoanFixture } from '@modules/loan/loan-test-fixture';
import { staffPermissions } from '@modules/staff/constants/staff.constants';
import { canReview } from './review-permissions';

describe('staff review policy', () => {
  const reader: AuthenticatedUser = {
    id: 'reviewer',
    actorType: 'STAFF',
    roles: ['EMPLOYEE'],
    permissions: [Permission.USER_READ, Permission.FINANCIAL_DATA_READ],
  };

  it('checks decisions inside the services before reading or updating records', async () => {
    const { service: loans } = await createLoanFixture();
    const ekyc: EkycService = await createTestService(EkycService);
    const denied = { code: 'AUTHORIZATION_FORBIDDEN', status: 403 };
    await expect(loans.approveLoan('loan', reader)).rejects.toMatchObject(
      denied,
    );
    await expect(
      loans.rejectLoan('loan', reader, 'test reason'),
    ).rejects.toMatchObject(denied);
    await expect(ekyc.revealCitizenId('profile', reader)).rejects.toMatchObject(
      denied,
    );
    await expect(ekyc.startReview('profile', reader)).rejects.toMatchObject(
      denied,
    );
    await expect(
      ekyc.decide('profile', reader, {
        action: 'REJECT',
        reason: 'test reason',
      }),
    ).rejects.toMatchObject(denied);
  });

  it('does not issue identity document URLs for read-only or decision-only staff', async () => {
    const sessions = { findOne: jest.fn() };
    const ekyc: EkycService = await createTestService(EkycService, {
      EkycProfile: {
        findOne: () => ({
          select: () => ({ exec: async () => ({ id: 'p1' }) }),
        }),
      },
      EkycSession: sessions,
    });
    const reviewer = {
      ...reader,
      permissions: [...reader.permissions, Permission.EKYC_DECIDE],
    };
    for (const actor of [reader, reviewer]) {
      await expect(ekyc.adminDetail('p1', actor)).resolves.toMatchObject({
        images: [],
      });
    }
    expect(sessions.findOne).not.toHaveBeenCalled();
  });

  it('requires an active staff role and the base read permission even for an admin', () => {
    const admin = {
      ...reader,
      roles: ['ADMIN'],
      permissions: staffPermissions('ADMIN'),
    };
    expect(canReview(admin, 'decideLoan')).toBe(true);
    expect(
      canReview(
        { ...admin, permissions: [Permission.LOAN_DECIDE] },
        'decideLoan',
      ),
    ).toBe(false);
    expect(
      canReview({ ...admin, permissions: reader.permissions }, 'decideEkyc'),
    ).toBe(false);
    expect(canReview({ ...admin, status: 'DISABLED' }, 'decideEkyc')).toBe(
      false,
    );
    expect(
      canReview({ ...admin, actorType: 'APP_USER' }, 'revealCitizenId'),
    ).toBe(false);
  });
});
