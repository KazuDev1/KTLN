import { JwtService } from '@nestjs/jwt';
import { Model } from 'mongoose';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { AuditLog } from '@infra/database/schemas/database.schemas';
import { StaffRefreshToken } from './schemas/staff-refresh-token.schema';
import { StaffUser } from './schemas/staff-user.schema';
import { StaffAuthService } from './staff-auth.service';
import { StaffAuthorizationService } from '@modules/auth/staff-authorization.service';
import { staffPermissions } from './constants/staff.constants';
const authorization = {
  permissions: async (role: 'ADMIN' | 'EMPLOYEE') => staffPermissions(role),
} as StaffAuthorizationService;

function model<T>(): Model<T> {
  return {} as Model<T>;
}

describe('StaffAuthService', () => {
  const activeStaff = {
    email: 'operator@example.com',
    fullName: 'Operations Employee',
    id: 'staff-1',
    lastLoginAt: null,
    role: 'EMPLOYEE' as const,
    status: 'ACTIVE' as const,
  };

  it('issues staff-only access and refresh tokens for an active staff user', async () => {
    const session = {
      endSession: jest.fn().mockResolvedValue(undefined),
      withTransaction: jest.fn(async (operation: () => Promise<unknown>) =>
        operation(),
      ),
    };
    const updateStaffUser = jest.fn(() => ({
      exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    }));
    const staffUsers = {
      db: { startSession: jest.fn().mockResolvedValue(session) },
      findOne: jest.fn(() => ({
        select: jest.fn(() => ({
          exec: jest.fn().mockResolvedValue(activeStaff),
        })),
      })),
      updateOne: updateStaffUser,
    } as unknown as Model<StaffUser>;
    const refreshTokens = {
      create: jest.fn().mockResolvedValue({}),
    } as unknown as Model<StaffRefreshToken>;
    const auditLogs = {
      create: jest.fn().mockResolvedValue({}),
    } as unknown as Model<AuditLog>;
    const signAsync = jest
      .fn()
      .mockResolvedValueOnce('staff-access-token')
      .mockResolvedValueOnce('staff-refresh-token');
    const jwt = {
      signAsync,
    } as unknown as JwtService;
    const hasher: PasswordHasher = {
      compare: jest.fn().mockResolvedValue(true),
      hash: jest.fn().mockResolvedValue('hashed-refresh-token'),
    };
    const service = new StaffAuthService(
      jwt,
      staffUsers,
      refreshTokens,
      auditLogs,
      hasher,
      authorization,
    );

    const result = await service.login(
      'OPERATOR@example.com',
      'LongPassword!1',
    );

    expect(result.actorType).toBe('STAFF');
    expect(result.user.roles).toEqual(['EMPLOYEE']);
    expect(signAsync).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        actorType: 'STAFF',
        tokenType: 'staff_access',
      }),
      expect.any(Object),
    );
    expect(signAsync).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        actorType: 'STAFF',
        tokenType: 'staff_refresh',
      }),
      expect.any(Object),
    );
  });

  it('blocks disabled staff from login', async () => {
    const updateStaffUser = jest.fn();
    const staffUsers = {
      findOne: jest.fn(() => ({
        select: jest.fn(() => ({
          exec: jest
            .fn()
            .mockResolvedValue({ ...activeStaff, status: 'DISABLED' }),
        })),
      })),
      updateOne: updateStaffUser,
    } as unknown as Model<StaffUser>;
    const hasher: PasswordHasher = {
      compare: jest.fn().mockResolvedValue(true),
      hash: jest.fn(),
    };
    const service = new StaffAuthService(
      {} as JwtService,
      staffUsers,
      model<StaffRefreshToken>(),
      model<AuditLog>(),
      hasher,
      authorization,
    );

    await expect(
      service.login('operator@example.com', 'LongPassword!1'),
    ).rejects.toMatchObject({ status: 401 });
    expect(updateStaffUser).not.toHaveBeenCalled();
  });
});
