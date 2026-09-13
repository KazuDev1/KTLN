import { Injectable, Inject } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AuditLog } from '@infra/database/schemas/database.schemas';
import { StaffRefreshToken } from './schemas/staff-refresh-token.schema';
import { StaffUser } from './schemas/staff-user.schema';
import { staffPermissions } from './constants/staff.constants';
import { createLogger } from '@common/logger';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

@Injectable()
export class StaffAuthService {
  private readonly logger = createLogger(StaffAuthService.name);

  constructor(
    private readonly jwtService: JwtService,
    @InjectModel(StaffUser.name) private readonly staffUsers: Model<StaffUser>,
    @InjectModel(StaffRefreshToken.name)
    private readonly refreshTokens: Model<StaffRefreshToken>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
  ) {}

  async login(email: string, password: string, persistent = false) {
    const staff = await this.staffUsers
      .findOne({ email: email.trim().toLowerCase() })
      .select('+passwordHash')
      .exec();
    if (
      !staff ||
      !(await this.passwordHasher.compare(password, staff.passwordHash))
    ) {
      throw new AppException(ErrorCode.INVALID_CREDENTIALS);
    }
    if (staff.status !== 'ACTIVE') {
      throw new AppException(ErrorCode.AUTH_USER_INACTIVE);
    }
    await this.staffUsers.updateOne(
      { id: staff.id },
      { $set: { lastLoginAt: new Date() } },
    );
    staff.lastLoginAt = new Date();
    await this.audit(staff.id, 'STAFF_LOGIN', staff.id, 'SUCCESS');
    return this.issueTokenPair(staff, persistent);
  }

  async refresh(refreshToken: string) {
    const payload = await this.verifyRefreshToken(refreshToken);
    const staff = await this.staffUsers.findOne({ id: payload.sub }).exec();
    if (!staff || staff.status !== 'ACTIVE') {
      throw new AppException(ErrorCode.AUTH_REFRESH_TOKEN_INVALID);
    }
    const tokens = await this.refreshTokens
      .find({
        expiresAt: { $gt: new Date() },
        revokedAt: null,
        staffUserId: staff.id,
      })
      .select('+tokenHash')
      .exec();
    const stored = await this.findRefreshToken(tokens, refreshToken);
    if (!stored) throw new AppException(ErrorCode.AUTH_REFRESH_TOKEN_INVALID);
    await this.refreshTokens.updateOne(
      { id: stored.id },
      { $set: { revokedAt: new Date() } },
    );
    return this.issueTokenPair(staff, Boolean(stored.persistent));
  }

  async logout(refreshToken?: string) {
    if (refreshToken) {
      try {
        const payload = await this.verifyRefreshToken(refreshToken);
        const tokens = await this.refreshTokens
          .find({ revokedAt: null, staffUserId: payload.sub })
          .select('+tokenHash')
          .exec();
        const stored = await this.findRefreshToken(tokens, refreshToken);
        if (stored) {
          await this.refreshTokens.updateOne(
            { id: stored.id },
            { $set: { revokedAt: new Date() } },
          );
        }
      } catch {
        // Logout is intentionally idempotent and does not disclose token state.
      }
    }
    return { success: true };
  }

  async me(staffUserId: string) {
    const staff = await this.staffUsers.findOne({ id: staffUserId }).exec();
    if (!staff || staff.status !== 'ACTIVE') {
      throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    }
    return this.safeStaff(staff);
  }

  private async issueTokenPair(staff: StaffUser, persistent: boolean) {
    const user = this.safeStaff(staff);
    const accessToken = await this.jwtService.signAsync(
      {
        actorType: 'STAFF',
        email: staff.email,
        permissions: user.permissions,
        role: staff.role,
        roles: [staff.role],
        status: staff.status,
        sub: staff.id,
        tokenType: 'staff_access',
      },
      { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
    );
    const refreshToken = await this.jwtService.signAsync(
      {
        actorType: 'STAFF',
        sub: staff.id,
        tokenType: 'staff_refresh',
      },
      { expiresIn: REFRESH_TOKEN_TTL_SECONDS, jwtid: randomUUID() },
    );
    await this.refreshTokens.create({
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      persistent,
      staffUserId: staff.id,
      tokenHash: await this.passwordHasher.hash(refreshToken),
    });
    return {
      accessToken,
      actorType: 'STAFF' as const,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      refreshExpiresIn: REFRESH_TOKEN_TTL_SECONDS,
      refreshPersistent: persistent,
      refreshToken,
      tokenType: 'Bearer',
      user,
    };
  }

  private safeStaff(staff: StaffUser) {
    return {
      email: staff.email,
      fullName: staff.fullName,
      id: staff.id,
      lastLoginAt: staff.lastLoginAt ?? null,
      name: staff.fullName,
      permissions: staffPermissions(staff.role),
      role: staff.role,
      roles: [staff.role],
      status: staff.status,
    };
  }

  private async verifyRefreshToken(token: string): Promise<{ sub: string }> {
    try {
      const payload = await this.jwtService.verifyAsync<{
        actorType?: string;
        sub?: string;
        tokenType?: string;
      }>(token);
      if (
        !payload.sub ||
        payload.actorType !== 'STAFF' ||
        payload.tokenType !== 'staff_refresh'
      ) {
        throw new Error('invalid staff refresh token');
      }
      return { sub: payload.sub };
    } catch {
      throw new AppException(ErrorCode.AUTH_REFRESH_TOKEN_INVALID);
    }
  }

  private async findRefreshToken(
    tokens: Array<{ id: string; persistent?: boolean; tokenHash: string }>,
    rawToken: string,
  ) {
    for (const token of tokens) {
      if (await this.passwordHasher.compare(rawToken, token.tokenHash)) {
        return token;
      }
    }
    return null;
  }

  private async audit(
    actorUserId: string,
    action: string,
    targetId: string,
    result: 'SUCCESS' | 'FAILED',
  ) {
    try {
      await this.auditLogs.create({
        action,
        actorUserId,
        result,
        targetId,
        targetType: 'STAFF_USER',
      });
    } catch {
      this.logger.error('Staff authentication audit delivery failed');
    }
  }
}
