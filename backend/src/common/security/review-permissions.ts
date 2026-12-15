import { ErrorCode } from '@common/constants/error-code.constant';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';

// Method permissions replace the controller permissions in PermissionsGuard.
export const reviewPermissions = {
  revealCitizenId: [Permission.USER_READ, Permission.EKYC_CITIZEN_ID_READ],
  decideEkyc: [Permission.USER_READ, Permission.EKYC_DECIDE],
  decideLoan: [Permission.FINANCIAL_DATA_READ, Permission.LOAN_DECIDE],
} as const;

type ReviewAction = keyof typeof reviewPermissions;

export function canReview(
  user: AuthenticatedUser,
  action: ReviewAction,
): boolean {
  return (
    user?.actorType === 'STAFF' &&
    Boolean(user.id) &&
    (user.status == null || user.status === 'ACTIVE') &&
    user.roles.some((role) => role === Role.ADMIN || role === Role.EMPLOYEE) &&
    reviewPermissions[action].every((permission) =>
      user.permissions.includes(permission),
    )
  );
}

export function requireReviewer(
  user: AuthenticatedUser,
  action: ReviewAction,
): string {
  if (!canReview(user, action)) {
    throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN, {
      message: 'Bạn không có quyền thực hiện thao tác này.',
    });
  }
  return user.id;
}
