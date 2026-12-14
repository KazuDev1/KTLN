import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Permission } from '@common/constants/permission.constant';
import { P2pRole } from '@common/constants/role.constant';
import { STAFF_ROLES, type StaffRole } from './constants/staff.constants';
import { StaffUser } from './schemas/staff-user.schema';
import {
  StaffAuthorizationService,
  ADMIN_PROTECTED_PERMISSIONS,
  ADMIN_ONLY_PERMISSIONS,
} from '@modules/auth/staff-authorization.service';
import { STAFF_PERMISSION_MATRIX } from './constants/staff-permission-matrix';

const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  ADMIN:
    'Administrator staff role. Permissions are stored per role; critical administration permissions remain protected.',
  EMPLOYEE:
    'Operational staff role. Permissions are stored per role; business-state checks and ADMIN-only boundaries remain enforced.',
};

const P2P_ROLE_DESCRIPTIONS: Record<string, string> = {
  BORROWER: 'Mobile app user submitting loan applications.',
  INVESTOR: 'Mobile app user funding loans on the marketplace.',
  LENDER: 'Legacy lending principal role kept for contract scoping.',
};

const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  SUPPORT_MANAGE: 'Manage support cases without financial actions',
  USER_CREATE:
    'Create staff accounts; the endpoint also requires the ADMIN role.',
  USER_READ: 'Read staff accounts; the endpoint also requires the ADMIN role.',
  EKYC_CITIZEN_ID_READ:
    'Reveal the full citizen ID on an eKYC review. Requires USER_READ.',
  EKYC_DECIDE: 'Claim, approve or reject eKYC reviews. Requires USER_READ.',
  LOAN_DECIDE:
    'Approve or reject a single loan application. Requires FINANCIAL_DATA_READ.',
  USER_UPDATE:
    'Change staff roles and account status; the endpoints also require the ADMIN role.',
  USER_MANAGE:
    'Read and update staff role permissions; ADMIN role and grantor authority checks are also required.',
  FINANCIAL_DATA_READ:
    'Read staff financial data, analytics, and reports protected by this permission.',
  SYSTEM_CONFIG_MANAGE:
    'Manage staff-facing system settings, storage, and analytics configuration protected by this permission.',
  DISBURSEMENT_APPROVE: 'Approve manual loan disbursements',
  DISBURSEMENT_RETRY: 'Retry failed loan disbursements',
  FINANCIAL_ORCHESTRATION:
    'Run financial orchestration actions protected by this permission.',
  FUNDING_RETRY: 'Retry funding processing protected by this permission.',
  FUNDING_REFUND_RETRY: 'Retry failed funding refund batches',
  INVESTMENT_REFUND: 'Process investment refunds protected by this permission.',
  INVESTOR_RETURN_RECONCILE:
    'Reconcile investor returns protected by this permission.',
};

@Injectable()
export class StaffRolesService {
  constructor(
    @InjectModel(StaffUser.name)
    private readonly staffUsers: Model<StaffUser>,
    private readonly authorization: StaffAuthorizationService,
  ) {}

  async getRoleCatalog() {
    const counts = await this.staffUsers
      .aggregate<{ _id: string; total: number; active: number }>([
        {
          $group: {
            _id: '$role',
            total: { $sum: 1 },
            active: {
              $sum: { $cond: [{ $eq: ['$status', 'ACTIVE'] }, 1, 0] },
            },
          },
        },
      ])
      .exec();
    const byRole = new Map(counts.map((row) => [row._id, row]));

    const roles = await Promise.all(
      STAFF_ROLES.map(async (role) => {
        const row = byRole.get(role);
        const policy = await this.authorization.policy(role);
        return {
          code: role,
          description: ROLE_DESCRIPTIONS[role],
          ...policy,
          lockedPermissions:
            role === 'ADMIN'
              ? ADMIN_PROTECTED_PERMISSIONS
              : ADMIN_ONLY_PERMISSIONS,
          staffCount: row?.total ?? 0,
          activeStaffCount: row?.active ?? 0,
        };
      }),
    );

    return {
      matrix: STAFF_PERMISSION_MATRIX,
      specialPermissions: Object.values(Permission).filter(
        (key) =>
          !STAFF_PERMISSION_MATRIX.some((row) =>
            Object.values(row.actions).includes(key),
          ),
      ),
      roles,
      permissions: Object.values(Permission).map((permission) => ({
        code: permission,
        description:
          PERMISSION_DESCRIPTIONS[permission] ??
          'Platform permission granted to staff roles.',
      })),
      p2pRoles: Object.values(P2pRole).map((role) => ({
        code: role,
        description: P2P_ROLE_DESCRIPTIONS[role] ?? 'Customer-side role.',
      })),
    };
  }
}
