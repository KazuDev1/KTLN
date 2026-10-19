import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Permission } from '@common/constants/permission.constant';
import { P2pRole } from '@common/constants/role.constant';
import {
  STAFF_ROLES,
  staffPermissions,
  type StaffRole,
} from './constants/staff.constants';
import { StaffUser } from './schemas/staff-user.schema';

const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  ADMIN:
    'Administrator staff role. Receives the fixed permission mapping and can access ADMIN-guarded staff account management.',
  EMPLOYEE:
    'Operational staff role. Receives the fixed permission mapping and role-guarded customer, eKYC, and loan review access subject to business state checks.',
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
  USER_UPDATE:
    'Change staff roles and account status; the endpoints also require the ADMIN role.',
  USER_MANAGE:
    'Read the fixed staff role catalog; staff role and status changes remain ADMIN-role guarded.',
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

    const roles = STAFF_ROLES.map((role) => {
      const row = byRole.get(role);
      return {
        code: role,
        description: ROLE_DESCRIPTIONS[role],
        permissions: staffPermissions(role),
        staffCount: row?.total ?? 0,
        activeStaffCount: row?.active ?? 0,
      };
    });

    return {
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
