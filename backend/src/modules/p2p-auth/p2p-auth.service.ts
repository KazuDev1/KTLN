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
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { ClientSession, Model } from 'mongoose';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { normalizeVietnamesePhoneNumber } from '@common/utils/phone-number.util';
import {
  AuditLog,
  BorrowerProfile,
  InvestorProfile,
  P2pDevelopmentCredential,
  P2pRefreshToken,
  P2pUser,
  P2pUserDocument,
  RegistrationJob,
} from '@infra/database/schemas/database.schemas';
import { P2pRoleCode } from '@infra/database/schemas/database.enums';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import {
  FINERACT_CLIENT,
  IDENTITY_PROVIDER,
} from '@integrations/integration.types';
import type {
  FineractClientApi,
  IdentityProviderClient,
} from '@integrations/integration.types';
import { FirebaseAuthService } from '@modules/firebase/firebase-auth.service';
import { P2pLoginDto } from './dto/p2p-login.dto';
import { RegisterDto, RegistrationRole } from './dto/register.dto';
import { PermissionService } from './permission.service';
import { assertValidTestRegistrationOtp } from './registration-otp.policy';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

@Injectable()
export class P2pAuthService {
  constructor(
    private readonly config: ConfigService,
    private readonly jwtService: JwtService,
    private readonly transactions: TransactionManagerService,
    @InjectModel(P2pUser.name)
    private readonly users: Model<P2pUser>,
    @InjectModel(BorrowerProfile.name)
    private readonly borrowerProfiles: Model<BorrowerProfile>,
    @InjectModel(InvestorProfile.name)
    private readonly investorProfiles: Model<InvestorProfile>,
    @InjectModel(RegistrationJob.name)
    private readonly registrationJobs: Model<RegistrationJob>,
    @InjectModel(P2pDevelopmentCredential.name)
    private readonly developmentCredentials: Model<P2pDevelopmentCredential>,
    @InjectModel(P2pRefreshToken.name)
    private readonly refreshTokens: Model<P2pRefreshToken>,
    @InjectModel(AuditLog.name)
    private readonly auditLogs: Model<AuditLog>,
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
    this.validateRegistration(input);

    const phoneNumber = normalizeVietnamesePhoneNumber(input.phoneNumber);
    const registration = this.resolveRegistrationRoles(input);
    const existing = await this.users.findOne({ phoneNumber }).exec();
    const existingJob = existing
      ? await this.registrationJobs.findOne({ userId: existing.id }).exec()
      : null;

    if (existingJob?.status === 'COMPLETED') {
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

    const user = await this.transactions.runInTransaction(async (session) => {
      const values = {
        dateOfBirth: input.dateOfBirth ?? null,
        email: input.email?.toLowerCase() ?? null,
        fullName: input.fullName.trim(),
        phoneNumber,
        phoneVerified: true,
        primaryRole: registration.primaryRole,
        roles: registration.roles,
      };
      let current: P2pUserDocument;
      if (existing) {
        current = await this.users
          .findOneAndUpdate(
            { id: existing.id },
            { $set: values },
            { returnDocument: 'after', runValidators: true, session },
          )
          .orFail()
          .exec();
      } else {
        current = new this.users(values);
        await current.save({ session });
      }
      await this.ensureRoleProfiles(session, current.id, registration.roles);
      return current;
    });

    const job = await this.registrationJobs
      .findOneAndUpdate(
        { userId: user.id },
        {
          $inc: { attemptCount: 1 },
          $set: {
            idempotencyKey: input.idempotencyKey ?? null,
            lastErrorCode: null,
          },
          $setOnInsert: { correlationId: randomUUID(), userId: user.id },
        },
        { returnDocument: 'after', runValidators: true, upsert: true },
      )
      .orFail()
      .exec();

    let provisionedIdentityId = user.keycloakUserId;
    try {
      const identity = provisionedIdentityId
        ? { id: provisionedIdentityId, phoneNumber }
        : await this.identityProvider.createUser({
            fullName: user.fullName,
            password: input.password,
            phoneNumber,
            roles: user.roles,
          });
      provisionedIdentityId = identity.id;

      await Promise.all([
        this.users.updateOne(
          { id: user.id },
          { $set: { keycloakUserId: identity.id } },
        ),
        this.registrationJobs.updateOne(
          { id: job.id },
          {
            $set: {
              keycloakUserId: identity.id,
              status: 'KEYCLOAK_CREATED',
            },
          },
        ),
      ]);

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

      const updated = await this.transactions.runInTransaction(
        async (session) => {
          if (
            this.config.get<string>('integrations.identityProvider') ===
            'development'
          ) {
            await this.developmentCredentials.updateOne(
              { userId: user.id },
              {
                $set: {
                  passwordHash: await this.passwordHasher.hash(input.password),
                },
                $setOnInsert: { userId: user.id },
              },
              { runValidators: true, session, upsert: true },
            );
          }
          await this.registrationJobs.updateOne(
            { id: job.id },
            {
              $set: {
                fineractClientId: fineract.id,
                status: 'COMPLETED',
              },
            },
            { session },
          );
          return this.users
            .findOneAndUpdate(
              { id: user.id },
              {
                $set: {
                  enabled: true,
                  fineractAccountNo: fineract.accountNo ?? null,
                  fineractClientId: fineract.id,
                  phoneVerified: true,
                  status: 'ACTIVE',
                },
              },
              { returnDocument: 'after', session },
            )
            .orFail()
            .exec();
        },
      );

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
      await this.registrationJobs.updateOne(
        { id: job.id },
        {
          $set: {
            compensationRequired: Boolean(provisionedIdentityId),
            lastErrorCode: 'REGISTRATION_PROVISIONING_FAILED',
            status: 'FAILED',
          },
        },
      );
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
    let user = await this.users
      .findOne({
        $or: [
          { firebaseUid: identity.firebaseUid },
          { phoneNumber: identity.phoneNumber },
        ],
      })
      .exec();

    if (!user) {
      user = await this.users.create({
        firebaseUid: identity.firebaseUid,
        fullName: identity.phoneNumber,
        phoneNumber: identity.phoneNumber,
        phoneVerified: true,
      });
    } else if (user.firebaseUid && user.firebaseUid !== identity.firebaseUid) {
      throw new UnauthorizedException({
        error: 'FIREBASE_TOKEN_INVALID',
        message: 'Firebase user does not match this account',
      });
    } else if (!user.firebaseUid || !user.phoneVerified) {
      user = await this.users
        .findOneAndUpdate(
          { id: user.id },
          {
            $set: {
              firebaseUid: identity.firebaseUid,
              phoneVerified: true,
            },
          },
          { returnDocument: 'after' },
        )
        .orFail()
        .exec();
    }

    if (user.status === 'PENDING_REGISTRATION') {
      return { phoneNumber: user.phoneNumber, registrationRequired: true };
    }
    if (!user.enabled || user.status !== 'ACTIVE') {
      throw this.invalidCredentials();
    }
    await this.users.updateOne(
      { id: user.id },
      { $set: { lastLoginAt: new Date() } },
    );
    await this.audit(user.id, 'FIREBASE_LOGIN', 'P2P_USER', user.id, 'SUCCESS');
    return this.issueTokenPair(user);
  }

  async login(input: P2pLoginDto) {
    const phoneNumber = normalizeVietnamesePhoneNumber(input.phoneNumber);
    const user = await this.users.findOne({ phoneNumber }).exec();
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
    const credential = await this.developmentCredentials
      .findOne({ userId: user.id })
      .select('+passwordHash')
      .exec();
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
    await this.users.updateOne(
      { id: user.id },
      { $set: { lastLoginAt: new Date() } },
    );
    await this.audit(user.id, 'LOGIN', 'P2P_USER', user.id, 'SUCCESS');
    return this.issueTokenPair(user);
  }

  async refresh(refreshToken: string) {
    const payload = await this.verifyRefreshToken(refreshToken);
    const user = await this.users.findOne({ id: payload.sub }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw this.invalidCredentials();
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
    if (!token) throw this.invalidCredentials();
    await this.refreshTokens.updateOne(
      { id: token.id },
      { $set: { revokedAt: new Date() } },
    );
    return this.issueTokenPair(user);
  }

  async logout(
    refreshToken?: string,
  ): Promise<{ message: string; success: boolean }> {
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
    await this.refreshTokens.updateMany(
      { revokedAt: null, userId },
      { $set: { revokedAt: new Date() } },
    );
    await this.audit(userId, 'LOGOUT_ALL', 'P2P_USER', userId, 'SUCCESS');
    return { success: true };
  }

  async me(userId: string) {
    const user = await this.users.findOne({ id: userId }).exec();
    if (!user) {
      throw new UnauthorizedException({
        error: 'INVALID_TOKEN',
        message: 'Token không hợp lệ',
      });
    }
    return this.safeUser(user);
  }

  private validateRegistration(input: RegisterDto): void {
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
  }

  private async issueTokenPair(user: P2pUserDocument) {
    const roles = user.roles;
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
      user: this.safeUser(user),
    };
  }

  private safeUser(user: P2pUserDocument) {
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
        user.roles,
      ),
      role: this.canonicalRole(user.primaryRole),
      roles: user.roles,
      status: user.status,
    };
  }

  private registrationResponse(user: P2pUserDocument) {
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
      if (payload.tokenType !== 'p2p_refresh') {
        throw new Error('Wrong token type');
      }
      return payload;
    } catch {
      throw this.invalidCredentials();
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
    ) {
      age -= 1;
    }
    return age;
  }

  private canonicalRole(role: P2pRoleCode): P2pRoleCode {
    return role === 'LENDER' ? RegistrationRole.INVESTOR : role;
  }

  private resolveRegistrationRoles(input: RegisterDto): {
    primaryRole: RegistrationRole;
    roles: P2pRoleCode[];
  } {
    if (input.role) return { primaryRole: input.role, roles: [input.role] };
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
    session: ClientSession,
    userId: string,
    roles: P2pRoleCode[],
  ): Promise<void> {
    if (roles.includes('BORROWER')) {
      await this.borrowerProfiles.updateOne(
        { userId },
        { $setOnInsert: { userId } },
        { session, upsert: true },
      );
    }
    if (roles.includes('INVESTOR') || roles.includes('LENDER')) {
      await this.investorProfiles.updateOne(
        { userId },
        { $setOnInsert: { userId } },
        { session, upsert: true },
      );
    }
  }

  private async audit(
    actorUserId: string | null,
    action: string,
    targetType: string,
    targetId: string,
    result: string,
    correlationId?: string,
  ): Promise<void> {
    await this.auditLogs.create({
      action,
      actorUserId,
      correlationId: correlationId ?? null,
      result,
      targetId,
      targetType,
    });
  }
}
