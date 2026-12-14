import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import type { IdentityProviderClient } from '@integrations/integration.types';
import { IDENTITY_PROVIDER } from '@integrations/integration.types';
import { KeycloakAccessTokenService } from '@integrations/keycloak-access-token.service';
import { StaffRefreshToken } from '@modules/staff/schemas/staff-refresh-token.schema';
import { StaffUser } from '@modules/staff/schemas/staff-user.schema';
import { User, UserDocument } from '@modules/users/schemas/user.schema';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { AuthIdentityService } from './auth-identity.service';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
} from './auth.constants';
import { PermissionService } from './permission.service';
import { RefreshToken } from './schemas/refresh-token.schema';
import { UserDevice } from './schemas/user-device.schema';
import { StaffAuthorizationService } from './staff-authorization.service';
@Injectable()
export class AuthSessionService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly identity: AuthIdentityService,
    private readonly keycloakAccessTokens: KeycloakAccessTokenService,
    @Optional()
    @InjectModel(StaffUser.name)
    private readonly staffUsers: Model<StaffUser> | undefined,
    @Optional()
    @InjectModel(StaffRefreshToken.name)
    private readonly staffRefreshTokens: Model<StaffRefreshToken> | undefined,
    @Inject(StaffAuthorizationService)
    private readonly staffAuthorization: StaffAuthorizationService | undefined,
    @InjectModel(User.name)
    private readonly users: Model<User>,
    private readonly permissionService: PermissionService,
    @Inject(IDENTITY_PROVIDER)
    private readonly identityProvider: IdentityProviderClient,
    @InjectModel(RefreshToken.name)
    private readonly refreshTokens: Model<RefreshToken>,
    @InjectModel(UserDevice.name)
    private readonly userDevices: Model<UserDevice>,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
  ) {}

  async validateAccessToken(token: string): Promise<{
    actorType: 'APP_USER' | 'STAFF';
    email?: string;
    permissions?: string[];
    phoneNumber?: string;
    role?: string;
    roles?: string[];
    status?: string;
    sub: string;
  }> {
    let payload: {
      actorType?: 'APP_USER' | 'CUSTOMER' | 'STAFF';
      email?: string;
      permissions?: string[];
      phoneNumber?: string;
      role?: string;
      roles?: string[];
      securityVersion?: number;
      sessionId?: string;
      status?: string;
      sub?: string;
      tokenType?: string;
    };
    try {
      payload = await this.jwtService.verifyAsync<{
        actorType?: 'APP_USER' | 'CUSTOMER' | 'STAFF';
        email?: string;
        permissions?: string[];
        phoneNumber?: string;
        role?: string;
        roles?: string[];
        securityVersion?: number;
        sessionId?: string;
        status?: string;
        sub?: string;
        tokenType?: string;
      }>(token);
    } catch {
      // A Keycloak customer token is not signed with the local JWT secret.
      // In non-development environments, allow its dedicated verifier to run.
      if (this.identity.usesDevelopmentIdentity()) {
        throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
      }
      try {
        const claims = await this.keycloakAccessTokens.verifyAccessToken(token);
        return this.identity.tokenPayloadForKeycloakSubject(claims.sub);
      } catch {
        throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
      }
    }

    if (!payload.sub) {
      throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    }
    if (payload.tokenType === 'staff_access') {
      if (payload.actorType !== 'STAFF') {
        throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
      }
      const staff = this.staffUsers
        ? await this.staffUsers.findOne({ id: payload.sub }).exec()
        : null;
      if (!staff || staff.status !== 'ACTIVE') {
        throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
      }
      if (
        payload.sessionId &&
        (!this.staffRefreshTokens ||
          !(await this.staffRefreshTokens
            .exists({
              expiresAt: { $gt: new Date() },
              id: payload.sessionId,
              revokedAt: null,
              staffUserId: staff.id,
            })
            .exec()))
      ) {
        throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
      }
      return {
        actorType: 'STAFF',
        email: staff.email,
        permissions: await this.staffAuthorization!.permissions(staff.role),
        role: staff.role,
        roles: [staff.role],
        status: staff.status,
        sub: staff.id,
      };
    }
    if (
      payload.tokenType !== 'p2p_access' ||
      (payload.actorType !== 'APP_USER' && payload.actorType !== 'CUSTOMER')
    ) {
      throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    }
    const user = await this.users.findOne({ id: payload.sub }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    }
    if (payload.securityVersion !== (user.securityVersion ?? 0)) {
      throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    }
    const normalizedUser = await this.identity.normalizeCustomerIdentity(user);
    return {
      actorType: 'APP_USER',
      email: normalizedUser.email ?? undefined,
      permissions: this.permissionService.getGrantedPermissions(
        normalizedUser.ekycStatus,
        normalizedUser.roles,
      ),
      phoneNumber: normalizedUser.phoneNumber,
      role: this.identity.canonicalRole(normalizedUser.primaryRole),
      roles: normalizedUser.roles,
      status: normalizedUser.status,
      sub: normalizedUser.id,
    };
  }

  async refresh(refreshToken: string) {
    if (!this.identity.usesDevelopmentIdentity()) {
      const tokens = await this.identityProvider.refreshUserToken(refreshToken);
      if (!tokens) throw this.identity.invalidCredentials();
      const user = await this.users
        .findOne({ keycloakUserId: tokens.subject })
        .exec();
      if (!user || !user.enabled || user.status !== 'ACTIVE') {
        throw this.identity.invalidCredentials();
      }
      return this.identity.keycloakTokenResponse(user, tokens);
    }
    const payload = await this.verifyRefreshToken(refreshToken);
    const user = await this.users.findOne({ id: payload.sub }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw this.identity.invalidCredentials();
    }
    const tokens = await this.refreshTokens
      .find({
        expiresAt: { $gt: new Date() },
        revokedAt: null,
        userId: user.id,
      })
      .select('+tokenHash')
      .exec();
    const token = await this.findRefreshToken(tokens, refreshToken);
    if (!token) throw this.identity.invalidCredentials();
    const revoked = await this.refreshTokens.updateOne(
      { id: token.id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    if (revoked.modifiedCount !== 1) throw this.identity.invalidCredentials();
    return this.issueTokenPair(user);
  }

  async logout(
    refreshToken?: string,
  ): Promise<{ message: string; success: boolean }> {
    if (!this.identity.usesDevelopmentIdentity()) {
      if (refreshToken) {
        try {
          await this.identityProvider.logout(refreshToken);
        } catch {
          // Logout remains idempotent and never exposes provider token state.
        }
      }
      return { message: 'ÄÄƒng xuáº¥t thÃ nh cÃ´ng', success: true };
    }
    if (refreshToken) {
      try {
        const payload = await this.verifyRefreshToken(refreshToken);
        const tokens = await this.refreshTokens
          .find({ revokedAt: null, userId: payload.sub })
          .select('+tokenHash')
          .exec();
        const token = await this.findRefreshToken(tokens, refreshToken);
        if (token) {
          await this.refreshTokens.updateOne(
            { id: token.id },
            { $set: { revokedAt: new Date() } },
          );
        }
      } catch {
        // Idempotent logout intentionally does not reveal token state.
      }
    }
    return { message: 'Đăng xuất thành công', success: true };
  }

  async logoutAll(userId: string): Promise<{ success: boolean }> {
    if (!this.identity.usesDevelopmentIdentity()) {
      const user = await this.users.findOne({ id: userId }).exec();
      if (user?.keycloakUserId) {
        await this.identityProvider.logoutAllSessions(user.keycloakUserId);
      }
      await this.users.updateOne(
        { id: userId },
        { $inc: { securityVersion: 1 } },
      );
      await this.identity.audit(
        userId,
        'LOGOUT_ALL',
        'P2P_USER',
        userId,
        'SUCCESS',
      );
      return { success: true };
    }
    await this.refreshTokens.updateMany(
      { revokedAt: null, userId },
      { $set: { revokedAt: new Date() } },
    );
    await this.userDevices.updateMany(
      { revokedAt: null, userId },
      { $set: { biometricEnabled: false, revokedAt: new Date() } },
    );
    await this.users.updateOne(
      { id: userId },
      { $inc: { securityVersion: 1 } },
    );
    await this.identity.audit(
      userId,
      'LOGOUT_ALL',
      'P2P_USER',
      userId,
      'SUCCESS',
    );
    return { success: true };
  }

  async issueTokenPair(user: UserDocument) {
    user = await this.identity.normalizeCustomerIdentity(user);
    const roles = user.roles;
    const primaryRole = user.primaryRole;
    const accessToken = await this.jwtService.signAsync(
      {
        actorType: 'APP_USER',
        ekycStatus: user.ekycStatus,
        permissions: this.permissionService.getGrantedPermissions(
          user.ekycStatus,
          roles,
        ),
        phoneNumber: user.phoneNumber,
        role: primaryRole,
        roles,
        securityVersion: user.securityVersion ?? 0,
        status: user.status,
        sub: user.id,
        tokenType: 'p2p_access',
      },
      { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
    );
    const refreshToken = await this.jwtService.signAsync(
      { actorType: 'APP_USER', sub: user.id, tokenType: 'p2p_refresh' },
      { expiresIn: REFRESH_TOKEN_TTL_SECONDS, jwtid: randomUUID() },
    );
    await this.refreshTokens.create({
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      tokenHash: await this.passwordHasher.hash(refreshToken),
      userId: user.id,
    });
    return {
      accessToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      nextAction: this.permissionService.getNextAction(user.ekycStatus),
      refreshExpiresIn: REFRESH_TOKEN_TTL_SECONDS,
      refreshToken,
      tokenType: 'Bearer',
      user: await this.identity.safeUser(user),
    };
  }

  private async verifyRefreshToken(
    token: string,
  ): Promise<{ sub: string; tokenType: string }> {
    try {
      const payload = await this.jwtService.verifyAsync<{
        actorType?: 'APP_USER';
        sub: string;
        tokenType: string;
      }>(token);
      // Existing customer refresh tokens did not have a discriminator. Keep
      // them valid until expiry; all newly issued tokens use APP_USER.
      if (
        payload.tokenType !== 'p2p_refresh' ||
        (payload.actorType !== undefined && payload.actorType !== 'APP_USER')
      ) {
        throw new AppException(ErrorCode.AUTH_REFRESH_TOKEN_INVALID);
      }
      return payload;
    } catch {
      throw this.identity.invalidCredentials();
    }
  }

  private async findRefreshToken(
    tokens: Array<{ id: string; tokenHash: string }>,
    rawToken: string,
  ) {
    for (const token of tokens) {
      if (await this.passwordHasher.compare(rawToken, token.tokenHash)) {
        return token;
      }
    }
    return null;
  }
}
