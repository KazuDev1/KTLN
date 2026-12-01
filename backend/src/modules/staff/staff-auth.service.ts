import { Injectable, Inject } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model, type ClientSession } from 'mongoose';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AuditLog } from '@infra/database/schemas/database.schemas';
import { StaffRefreshToken } from './schemas/staff-refresh-token.schema';
import { StaffUser } from './schemas/staff-user.schema';
import { StaffAuthorizationService } from '@modules/auth/staff-authorization.service';
import { createLogger } from '@common/logger';
import { generateCanonicalId } from '@common/utils/id-generator';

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
    private readonly staffAuthorization: StaffAuthorizationService,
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
    const session = await this.staffUsers.db.startSession();
    let tokenPair!: Awaited<ReturnType<StaffAuthService['createTokenPair']>>;
    try {
      await session.withTransaction(async () => {
        const lastLoginAt = new Date();
        const loginLock = await this.staffUsers
          .updateOne(
            { id: staff.id, role: staff.role, status: 'ACTIVE' },
            {
              $inc: { adminSafetyVersion: 1 },
              $set: { lastLoginAt },
            },
            { session },
          )
          .exec();
        if (loginLock.matchedCount !== 1) {
          throw new AppException(ErrorCode.STAFF_ACCOUNT_CHANGED);
        }

        staff.lastLoginAt = lastLoginAt;
        const issued = await this.issueTokenPair(staff, persistent, session);
        await this.audit(
          staff.id,
          'STAFF_LOGIN',
          staff.id,
          'SUCCESS',
          {},
          session,
        );
        tokenPair = issued;
      });
    } finally {
      await session.endSession();
    }
    return tokenPair;
  }

  async refresh(refreshToken: string) {
    const payload = await this.verifyRefreshToken(refreshToken);
    const session = await this.staffUsers.db.startSession();
    let tokenPair: Awaited<
      ReturnType<StaffAuthService['createTokenPair']>
    > | null = null;

    try {
      tokenPair = await session.withTransaction(async () => {
        const now = new Date();
        const staff = await this.staffUsers
          .findOne({ id: payload.sub })
          .session(session)
          .exec();
        if (!staff || staff.status !== 'ACTIVE') {
          throw new AppException(ErrorCode.AUTH_REFRESH_TOKEN_INVALID);
        }

        const stored = payload.sessionId
          ? await this.refreshTokens
              .findOne({
                id: payload.sessionId,
                expiresAt: { $gt: now },
                revokedAt: null,
                staffUserId: staff.id,
              })
              .select('+tokenHash')
              .session(session)
              .exec()
          : await this.findRefreshToken(
              await this.refreshTokens
                .find({
                  expiresAt: { $gt: now },
                  revokedAt: null,
                  staffUserId: staff.id,
                })
                .select('+tokenHash')
                .session(session)
                .exec(),
              refreshToken,
            );
        if (!stored) {
          throw new AppException(ErrorCode.AUTH_REFRESH_TOKEN_INVALID);
        }
        const matchesStoredHash = payload.sessionId
          ? await this.passwordHasher.compare(refreshToken, stored.tokenHash)
          : true;
        if (!matchesStoredHash) {
          throw new AppException(ErrorCode.AUTH_REFRESH_TOKEN_INVALID);
        }

        // Serialize refresh with staff role/status changes. The same document
        // is written by staff management transactions, so a disable or role
        // change cannot race past this session check.
        const staffLock = await this.staffUsers
          .updateOne(
            { id: staff.id, role: staff.role, status: 'ACTIVE' },
            { $inc: { adminSafetyVersion: 1 } },
            { session, timestamps: false },
          )
          .exec();
        if (staffLock.matchedCount !== 1) {
          throw new AppException(ErrorCode.AUTH_REFRESH_TOKEN_INVALID);
        }

        const nextTokens = await this.createTokenPair(
          staff,
          Boolean(stored.persistent),
          stored.id,
        );
        const nextTokenHash = await this.passwordHasher.hash(
          nextTokens.refreshToken,
        );
        const rotated = await this.refreshTokens
          .updateOne(
            {
              expiresAt: { $gt: now },
              id: stored.id,
              revokedAt: null,
              staffUserId: staff.id,
              tokenHash: stored.tokenHash,
            },
            {
              $set: {
                expiresAt: new Date(
                  now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000,
                ),
                tokenHash: nextTokenHash,
              },
            },
            { session },
          )
          .exec();
        if (rotated.modifiedCount !== 1) {
          throw new AppException(ErrorCode.AUTH_REFRESH_TOKEN_INVALID);
        }
        await this.audit(
          staff.id,
          'STAFF_SESSION_REFRESHED',
          staff.id,
          'SUCCESS',
          { sessionId: stored.id },
          session,
        );
        return nextTokens;
      });
    } finally {
      await session.endSession();
    }

    if (!tokenPair) {
      throw new AppException(ErrorCode.AUTH_REFRESH_TOKEN_INVALID);
    }
    return tokenPair;
  }

  async logout(refreshToken?: string) {
    if (refreshToken) {
      let payload: { sessionId?: string; sub: string };
      try {
        payload = await this.verifyRefreshToken(refreshToken);
      } catch {
        // Logout is intentionally idempotent and does not disclose token state.
        return { success: true };
      }

      const stored = payload.sessionId
        ? await this.refreshTokens
            .findOne({
              id: payload.sessionId,
              revokedAt: null,
              staffUserId: payload.sub,
            })
            .exec()
        : await this.findRefreshToken(
            await this.refreshTokens
              .find({ revokedAt: null, staffUserId: payload.sub })
              .select('+tokenHash')
              .exec(),
            refreshToken,
          );
      if (stored) {
        const revoked = await this.refreshTokens.updateOne(
          { id: stored.id, revokedAt: null, staffUserId: payload.sub },
          { $set: { revokedAt: new Date() } },
        );
        if (revoked.modifiedCount === 1) {
          await this.audit(
            payload.sub,
            'STAFF_SESSION_LOGOUT',
            payload.sub,
            'SUCCESS',
            { sessionId: stored.id },
          );
        }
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

  private async issueTokenPair(
    staff: StaffUser,
    persistent: boolean,
    session: ClientSession,
  ) {
    const sessionId = generateCanonicalId('stok');
    const tokens = await this.createTokenPair(staff, persistent, sessionId);
    await this.refreshTokens.create(
      [
        {
          expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
          id: sessionId,
          persistent,
          staffUserId: staff.id,
          tokenHash: await this.passwordHasher.hash(tokens.refreshToken),
        },
      ],
      { session },
    );
    return tokens;
  }

  private async createTokenPair(
    staff: StaffUser,
    persistent: boolean,
    sessionId: string,
  ) {
    const user = await this.safeStaff(staff);
    const accessToken = await this.jwtService.signAsync(
      {
        actorType: 'STAFF',
        email: staff.email,
        permissions: user.permissions,
        role: staff.role,
        roles: [staff.role],
        sessionId,
        status: staff.status,
        sub: staff.id,
        tokenType: 'staff_access',
      },
      { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
    );
    const refreshToken = await this.jwtService.signAsync(
      {
        actorType: 'STAFF',
        sessionId,
        sub: staff.id,
        tokenType: 'staff_refresh',
      },
      { expiresIn: REFRESH_TOKEN_TTL_SECONDS, jwtid: randomUUID() },
    );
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

  private async safeStaff(staff: StaffUser) {
    return {
      email: staff.email,
      fullName: staff.fullName,
      id: staff.id,
      lastLoginAt: staff.lastLoginAt ?? null,
      name: staff.fullName,
      permissions: await this.staffAuthorization.permissions(staff.role),
      role: staff.role,
      roles: [staff.role],
      status: staff.status,
    };
  }

  private async verifyRefreshToken(
    token: string,
  ): Promise<{ sessionId?: string; sub: string }> {
    try {
      const payload = await this.jwtService.verifyAsync<{
        actorType?: string;
        sessionId?: string;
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
      return {
        ...(typeof payload.sessionId === 'string'
          ? { sessionId: payload.sessionId }
          : {}),
        sub: payload.sub,
      };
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
    metadata: Record<string, unknown> = {},
    session?: ClientSession,
  ) {
    try {
      const entry = {
        action,
        actorUserId,
        metadata,
        result,
        targetId,
        targetType: 'STAFF_USER',
      };
      if (session) {
        await this.auditLogs.create([entry], { session });
      } else {
        await this.auditLogs.create(entry);
      }
    } catch {
      if (session) throw new AppException(ErrorCode.STAFF_AUDIT_WRITE_FAILED);
      this.logger.error(
        'Staff authentication audit delivery failed for [redacted]',
      );
    }
  }
}
