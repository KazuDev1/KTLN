import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { P2pRoleCode, P2pUser, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '@infra/database/prisma.service';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { normalizeVietnamesePhoneNumber } from '@common/utils/phone-number.util';
import {
  FINERACT_CLIENT,
  IDENTITY_PROVIDER,
} from '@integrations/integration.types';
import type {
  FineractClientApi,
  IdentityProviderClient,
} from '@integrations/integration.types';
import { RegisterDto, RegistrationRole } from './dto/register.dto';
import { P2pLoginDto } from './dto/p2p-login.dto';
import { PermissionService } from './permission.service';
import { FirebaseAuthService } from '@modules/firebase/firebase-auth.service';
import { assertValidTestRegistrationOtp } from './registration-otp.policy';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

type P2pUserWithRoles = P2pUser & { roles: { role: P2pRoleCode }[] };

@Injectable()
export class P2pAuthService {
  constructor(
    private readonly config: ConfigService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
    @Inject(IDENTITY_PROVIDER)
    private readonly identityProvider: IdentityProviderClient,
    @Inject(FINERACT_CLIENT) private readonly fineractClient: FineractClientApi,
    private readonly permissionService: PermissionService,
    private readonly firebaseAuthService: FirebaseAuthService,
  ) {}

  async register(input: RegisterDto) {
    assertValidTestRegistrationOtp({
      environment: this.config.get<string>('app.environment'),
      expectedOtp: this.config.get<string>('auth.registrationTestOtp'),
      providedOtp: input.otpCode,
    });

    if (input.password !== input.confirmPassword) {
      throw new BadRequestException({
        error: 'VALIDATION_ERROR',
        message: 'Mật khẩu xác nhận không khớp',
      });
    }
    if (!input.acceptedTerms || !input.acceptedPrivacyPolicy) {
      throw new BadRequestException({
        error: 'VALIDATION_ERROR',
        message: 'Bạn phải đồng ý điều khoản và chính sách bảo mật',
      });
    }
    if (input.dateOfBirth && this.calculateAge(input.dateOfBirth) < 18) {
      throw new BadRequestException({
        error: 'VALIDATION_ERROR',
        message: 'Người dùng phải đủ 18 tuổi',
      });
    }

    const phoneNumber = normalizeVietnamesePhoneNumber(input.phoneNumber);
    const registration = this.resolveRegistrationRoles(input);
    const registrationRole = registration.primaryRole;
    const assignedRoles = registration.roles;
    const existing = await this.prisma.p2pUser.findUnique({
      include: { roles: true, registrationJob: true },
      where: { phoneNumber },
    });

    if (existing?.registrationJob?.status === 'COMPLETED') {
      throw new ConflictException({
        error: 'PHONE_ALREADY_REGISTERED',
        message: 'Phone number is already registered',
      });
    }
    if (
      existing &&
      existing.status !== 'PENDING_REGISTRATION' &&
      !input.idempotencyKey
    ) {
      throw new ConflictException({
        error: 'PHONE_ALREADY_REGISTERED',
        message: 'Số điện thoại đã được đăng ký',
      });
    }

    const user = await this.prisma.$transaction(async (transaction) => {
      const userData = {
        dateOfBirth: input.dateOfBirth,
        email: input.email?.toLowerCase(),
        fullName: input.fullName.trim(),
        phoneNumber,
        phoneVerified: true,
        primaryRole: registrationRole,
      };

      if (existing) {
        const updated = await transaction.p2pUser.update({
          data: {
            ...userData,
            roles: {
              deleteMany: {},
              createMany: {
                data: assignedRoles.map((role) => ({ role })),
              },
            },
          },
          include: { roles: true },
          where: { id: existing.id },
        });
        await this.ensureRoleProfiles(transaction, updated.id, assignedRoles);
        return updated;
      }

      const created = await transaction.p2pUser.create({
        data: {
          ...userData,
          roles: {
            createMany: {
              data: assignedRoles.map((role) => ({ role })),
            },
          },
        },
        include: { roles: true },
      });
      await this.ensureRoleProfiles(transaction, created.id, assignedRoles);
      return created;
    });
    const job = await this.prisma.registrationJob.upsert({
      create: {
        correlationId: randomUUID(),
        idempotencyKey: input.idempotencyKey,
        userId: user.id,
      },
      update: { attemptCount: { increment: 1 }, lastErrorCode: null },
      where: { userId: user.id },
    });

    try {
      const identity = user.keycloakUserId
        ? { id: user.keycloakUserId, phoneNumber }
        : await this.identityProvider.createUser({
            fullName: user.fullName,
            password: input.password,
            phoneNumber,
            roles: user.roles.map((role) => role.role),
          });

      await this.prisma.p2pUser.update({
        data: { keycloakUserId: identity.id },
        where: { id: user.id },
      });
      await this.prisma.registrationJob.update({
        data: { keycloakUserId: identity.id, status: 'KEYCLOAK_CREATED' },
        where: { id: job.id },
      });

      const fineract = user.fineractClientId
        ? {
            accountNo: user.fineractAccountNo ?? undefined,
            id: user.fineractClientId,
          }
        : ((await this.fineractClient.findClientByExternalId(user.id)) ??
          (await this.fineractClient.createClient({
            dateOfBirth: user.dateOfBirth ?? undefined,
            externalId: user.id,
            fullName: user.fullName,
            phoneNumber,
          })));

      const updated = await this.prisma.$transaction(async (transaction) => {
        if (
          this.config.get<string>('integrations.identityProvider') ===
          'development'
        ) {
          await transaction.p2pDevelopmentCredential.upsert({
            create: {
              passwordHash: await this.passwordHasher.hash(input.password),
              userId: user.id,
            },
            update: {
              passwordHash: await this.passwordHasher.hash(input.password),
            },
            where: { userId: user.id },
          });
        }

        await transaction.registrationJob.update({
          data: { fineractClientId: fineract.id, status: 'COMPLETED' },
          where: { id: job.id },
        });
        return transaction.p2pUser.update({
          data: {
            enabled: true,
            fineractAccountNo: fineract.accountNo,
            fineractClientId: fineract.id,
            phoneVerified: true,
            status: 'ACTIVE',
          },
          include: { roles: true },
          where: { id: user.id },
        });
      });

      await this.audit(
        null,
        'REGISTRATION_COMPLETED',
        'P2P_USER',
        updated.id,
        'SUCCESS',
        job.correlationId,
      );
      return this.registrationResponse(updated);
    } catch (error) {
      await this.prisma.registrationJob.update({
        data: {
          compensationRequired: Boolean(user.keycloakUserId),
          lastErrorCode: 'REGISTRATION_PROVISIONING_FAILED',
          status: 'FAILED',
        },
        where: { id: job.id },
      });
      await this.audit(
        null,
        'REGISTRATION_FAILED',
        'P2P_USER',
        user.id,
        'FAILED',
        job.correlationId,
      );
      if (
        error instanceof BadRequestException ||
        error instanceof ConflictException
      ) {
        throw error;
      }
      throw new ServiceUnavailableException({
        error: 'REGISTRATION_PROVISIONING_FAILED',
        message: 'Không thể hoàn tất đăng ký, vui lòng thử lại',
      });
    }
  }

  async firebaseLogin(idToken: string) {
    const identity =
      await this.firebaseAuthService.verifyFirebaseToken(idToken);
    let user = await this.prisma.p2pUser.findFirst({
      include: { roles: true },
      where: {
        OR: [
          { firebaseUid: identity.firebaseUid },
          { phoneNumber: identity.phoneNumber },
        ],
      },
    });

    if (!user) {
      user = await this.prisma.p2pUser.create({
        data: {
          firebaseUid: identity.firebaseUid,
          fullName: identity.phoneNumber,
          phoneNumber: identity.phoneNumber,
          phoneVerified: true,
        },
        include: { roles: true },
      });
    } else if (user.firebaseUid && user.firebaseUid !== identity.firebaseUid) {
      throw new UnauthorizedException({
        error: 'FIREBASE_TOKEN_INVALID',
        message: 'Firebase user does not match this account',
      });
    } else if (!user.firebaseUid || !user.phoneVerified) {
      user = await this.prisma.p2pUser.update({
        data: { firebaseUid: identity.firebaseUid, phoneVerified: true },
        include: { roles: true },
        where: { id: user.id },
      });
    }

    if (user.status === 'PENDING_REGISTRATION') {
      return {
        phoneNumber: user.phoneNumber,
        registrationRequired: true,
      };
    }

    if (!user.enabled || user.status !== 'ACTIVE') {
      throw this.invalidCredentials();
    }

    await this.prisma.p2pUser.update({
      data: { lastLoginAt: new Date() },
      where: { id: user.id },
    });
    await this.audit(user.id, 'FIREBASE_LOGIN', 'P2P_USER', user.id, 'SUCCESS');
    return this.issueTokenPair(user);
  }

  async login(input: P2pLoginDto) {
    const phoneNumber = normalizeVietnamesePhoneNumber(input.phoneNumber);
    const user = await this.findUserWithRoles(phoneNumber);
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw this.invalidCredentials();
    }
    if (
      this.config.get<string>('integrations.identityProvider') !== 'development'
    ) {
      throw new ServiceUnavailableException({
        error: 'KEYCLOAK_UNAVAILABLE',
        message: 'Đăng nhập phải được thực hiện bằng Keycloak PKCE',
      });
    }
    const credential = await this.prisma.p2pDevelopmentCredential.findUnique({
      where: { userId: user.id },
    });
    if (
      !credential ||
      !(await this.passwordHasher.compare(
        input.password,
        credential.passwordHash,
      ))
    ) {
      await this.audit(user.id, 'LOGIN', 'P2P_USER', user.id, 'FAILED');
      throw this.invalidCredentials();
    }
    await this.prisma.p2pUser.update({
      data: { lastLoginAt: new Date() },
      where: { id: user.id },
    });
    await this.audit(user.id, 'LOGIN', 'P2P_USER', user.id, 'SUCCESS');
    return this.issueTokenPair(user);
  }

  async refresh(refreshToken: string) {
    const payload = await this.verifyRefreshToken(refreshToken);
    const user = await this.prisma.p2pUser.findUnique({
      include: { roles: true },
      where: { id: payload.sub },
    });
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw this.invalidCredentials();
    }
    const tokens = await this.prisma.p2pRefreshToken.findMany({
      where: {
        expiresAt: { gt: new Date() },
        revokedAt: null,
        userId: user.id,
      },
    });
    const token = await this.findRefreshToken(tokens, refreshToken);
    if (!token) {
      throw this.invalidCredentials();
    }
    await this.prisma.p2pRefreshToken.update({
      data: { revokedAt: new Date() },
      where: { id: token.id },
    });
    return this.issueTokenPair(user);
  }

  async logout(
    refreshToken?: string,
  ): Promise<{ message: string; success: boolean }> {
    if (refreshToken) {
      try {
        const payload = await this.verifyRefreshToken(refreshToken);
        const tokens = await this.prisma.p2pRefreshToken.findMany({
          where: { revokedAt: null, userId: payload.sub },
        });
        const token = await this.findRefreshToken(tokens, refreshToken);
        if (token) {
          await this.prisma.p2pRefreshToken.update({
            data: { revokedAt: new Date() },
            where: { id: token.id },
          });
        }
      } catch {
        // Logout is intentionally idempotent and must not disclose token state.
      }
    }
    return { message: 'Đăng xuất thành công', success: true };
  }

  async logoutAll(userId: string): Promise<{ success: boolean }> {
    await this.prisma.p2pRefreshToken.updateMany({
      data: { revokedAt: new Date() },
      where: { revokedAt: null, userId },
    });
    await this.audit(userId, 'LOGOUT_ALL', 'P2P_USER', userId, 'SUCCESS');
    return { success: true };
  }

  async me(userId: string) {
    const user = await this.prisma.p2pUser.findUnique({
      include: { roles: true },
      where: { id: userId },
    });
    if (!user) {
      throw new UnauthorizedException({
        error: 'INVALID_TOKEN',
        message: 'Token không hợp lệ',
      });
    }
    return this.safeUser(user);
  }

  private async findUserWithRoles(
    phoneNumber: string,
  ): Promise<P2pUserWithRoles | null> {
    return this.prisma.p2pUser.findUnique({
      include: { roles: true },
      where: { phoneNumber },
    });
  }

  private async issueTokenPair(user: P2pUserWithRoles) {
    const roles = user.roles.map((item) => item.role);
    const primaryRole = this.canonicalRole(user.primaryRole);
    const accessToken = await this.jwtService.signAsync(
      {
        ekycStatus: user.ekycStatus,
        permissions: this.permissionService.getGrantedPermissions(
          user.ekycStatus,
          roles,
        ),
        phoneNumber: user.phoneNumber,
        role: primaryRole,
        roles,
        status: user.status,
        sub: user.id,
        tokenType: 'p2p_access',
      },
      { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
    );
    const refreshToken = await this.jwtService.signAsync(
      { sub: user.id, tokenType: 'p2p_refresh' },
      { expiresIn: REFRESH_TOKEN_TTL_SECONDS, jwtid: randomUUID() },
    );
    await this.prisma.p2pRefreshToken.create({
      data: {
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
        tokenHash: await this.passwordHasher.hash(refreshToken),
        userId: user.id,
      },
    });
    return {
      accessToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      nextAction: this.permissionService.getNextAction(user.ekycStatus),
      refreshExpiresIn: REFRESH_TOKEN_TTL_SECONDS,
      refreshToken,
      tokenType: 'Bearer',
      user: this.safeUser(user),
    };
  }

  private safeUser(user: P2pUserWithRoles) {
    return {
      createdAt: user.createdAt,
      ekycStatus: user.ekycStatus,
      fineractProvisioned: Boolean(user.fineractClientId),
      fullName: user.fullName,
      id: user.id,
      keycloakProvisioned: Boolean(user.keycloakUserId),
      nextAction: this.permissionService.getNextAction(user.ekycStatus),
      phoneNumber: user.phoneNumber,
      permissions: this.permissionService.getPermissions(
        user.ekycStatus,
        user.roles.map((item) => item.role),
      ),
      role: this.canonicalRole(user.primaryRole),
      roles: user.roles.map((item) => item.role),
      status: user.status,
    };
  }

  private registrationResponse(user: P2pUserWithRoles) {
    return { ...this.safeUser(user), createdAt: user.createdAt };
  }

  private async verifyRefreshToken(
    token: string,
  ): Promise<{ sub: string; tokenType: string }> {
    try {
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        tokenType: string;
      }>(token);
      if (payload.tokenType !== 'p2p_refresh')
        throw new Error('wrong token type');
      return payload;
    } catch {
      throw this.invalidCredentials();
    }
  }

  private async findRefreshToken(
    tokens: { id: string; tokenHash: string }[],
    rawToken: string,
  ) {
    for (const token of tokens) {
      if (await this.passwordHasher.compare(rawToken, token.tokenHash))
        return token;
    }
    return null;
  }

  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException({
      error: 'INVALID_CREDENTIALS',
      message: 'Thông tin đăng nhập không hợp lệ',
    });
  }

  private calculateAge(dateOfBirth: Date): number {
    const today = new Date();
    let age = today.getUTCFullYear() - dateOfBirth.getUTCFullYear();
    const monthDifference = today.getUTCMonth() - dateOfBirth.getUTCMonth();
    if (
      monthDifference < 0 ||
      (monthDifference === 0 && today.getUTCDate() < dateOfBirth.getUTCDate())
    )
      age -= 1;
    return age;
  }

  private canonicalRole(role: P2pRoleCode): P2pRoleCode {
    return role === 'LENDER' ? RegistrationRole.INVESTOR : role;
  }

  private resolveRegistrationRoles(input: RegisterDto): {
    primaryRole: RegistrationRole;
    roles: P2pRoleCode[];
  } {
    if (input.role) {
      return { primaryRole: input.role, roles: [input.role] };
    }
    const legacyRoles = [...new Set(input.roles ?? [])];
    if (!legacyRoles.length) {
      throw new BadRequestException({
        error: 'VALIDATION_ERROR',
        message: 'Registration role is required',
      });
    }
    if (
      legacyRoles.some(
        (role) => !['BORROWER', 'INVESTOR', 'LENDER'].includes(role),
      )
    ) {
      throw new BadRequestException({
        error: 'INVALID_REGISTRATION_ROLE',
        message: 'Only BORROWER or INVESTOR registration is allowed',
      });
    }
    return {
      primaryRole: legacyRoles.includes('BORROWER')
        ? RegistrationRole.BORROWER
        : RegistrationRole.INVESTOR,
      roles: legacyRoles,
    };
  }

  private async ensureRoleProfiles(
    transaction: Prisma.TransactionClient,
    userId: string,
    roles: P2pRoleCode[],
  ): Promise<void> {
    if (roles.includes('BORROWER')) {
      await transaction.borrowerProfile.upsert({
        create: { userId },
        update: {},
        where: { userId },
      });
    }
    if (roles.includes('INVESTOR') || roles.includes('LENDER')) {
      await transaction.investorProfile.upsert({
        create: { userId },
        update: {},
        where: { userId },
      });
    }
  }

  private async audit(
    actorUserId: string | null,
    action: string,
    targetType: string,
    targetId: string,
    result: string,
    correlationId?: string,
  ) {
    await this.prisma.auditLog.create({
      data: {
        action,
        actorUserId,
        correlationId,
        result,
        targetId,
        targetType,
      },
    });
  }
}
