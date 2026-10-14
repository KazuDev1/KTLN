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
    'Full platform administration: staff accounts, system configuration, financial data and reviews.',
  EMPLOYEE:
    'Operational access: customer directories, loan and eKYC reviews, read-only financial data, and funding refund retries.',
};

const P2P_ROLE_DESCRIPTIONS: Record<string, string> = {
  BORROWER: 'Mobile app user submitting loan applications.',
  INVESTOR: 'Mobile app user funding loans on the marketplace.',
  LENDER: 'Legacy lending principal role kept for contract scoping.',
};

const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  SUPPORT_MANAGE: 'Manage support cases without financial actions',
  USER_CREATE: 'Create staff accounts',
  USER_READ: 'View staff accounts',
  USER_UPDATE: 'Edit staff accounts',
  USER_MANAGE: 'Manage roles and account status',
  FINANCIAL_DATA_READ: 'View Fineract financial data',
  SYSTEM_CONFIG_MANAGE: 'Manage storage and system audit configuration',
  DISBURSEMENT_APPROVE: 'Approve manual loan disbursements',
  DISBURSEMENT_RETRY: 'Retry failed loan disbursements',
  FUNDING_REFUND_RETRY: 'Retry failed funding refund batches',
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
