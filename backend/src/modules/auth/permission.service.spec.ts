import type { EkycStatus } from '@infra/database/schemas/database.enums';
import { PermissionService } from './permission.service';

describe('Customer PermissionService', () => {
  const service = new PermissionService();

  it.each<[EkycStatus, ReturnType<PermissionService['getNextAction']>]>([
    ['NOT_STARTED', 'START_EKYC'],
    ['IN_PROGRESS', 'CONTINUE_EKYC'],
    ['SUBMITTED', 'WAIT_FOR_REVIEW'],
    ['PENDING', 'WAIT_FOR_REVIEW'],
    ['MANUAL_REVIEW', 'WAIT_FOR_REVIEW'],
    ['REJECTED', 'RETRY_EKYC'],
    ['EXPIRED', 'REVERIFY'],
    ['APPROVED', 'NONE'],
  ])('maps %s to the correct next action', (status, nextAction) => {
    expect(service.getNextAction(status)).toBe(nextAction);
  });

  it('allows financial capabilities only after approval', () => {
    expect(service.getPermissions('NOT_STARTED')).toEqual({
      canAccessMarketplace: true,
      canBorrow: false,
      canCreateWallet: false,
      canDeposit: false,
      canInvest: false,
      canLinkBank: false,
      canViewProfile: true,
      canWithdraw: false,
    });
    expect(service.getPermissions('APPROVED')).toMatchObject({
      canBorrow: true,
      canCreateWallet: true,
      canDeposit: true,
      canInvest: true,
      canLinkBank: true,
      canWithdraw: true,
    });
  });
});
