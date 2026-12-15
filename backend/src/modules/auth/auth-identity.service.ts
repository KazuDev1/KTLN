import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import { CustomerRoleCode } from '@infra/database/schemas/database.enums';
import { AuditLog } from '@infra/database/schemas/database.schemas';
import type {
  IdentityProviderClient,
  IdentityTokenSet,
} from '@integrations/integration.types';
import { IDENTITY_PROVIDER } from '@integrations/integration.types';
import { User, UserDocument } from '@modules/users/schemas/user.schema';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { ClientSession, Model } from 'mongoose';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { FineractClientMapping } from '../fineract/schemas/fineract-client.schema';
import { SavingsAccount } from '../fineract/schemas/savings-account.schema';
import { InvestorProfile } from '../investor/schemas/investor-profile.schema';
import { RegisterDto, RegistrationRole } from './dto/register.dto';
import { PermissionService } from './permission.service';
import { P2pDevelopmentCredential } from './schemas/p2p-development-credential.schema';
@Injectable()
export class AuthIdentityService {
  constructor(
    private readonly config: ConfigService,
    @InjectModel(User.name)
    private readonly users: Model<User>,
    @InjectModel(BorrowerProfile.name)
    private readonly borrowerProfiles: Model<BorrowerProfile>,
    @InjectModel(InvestorProfile.name)
    private readonly investorProfiles: Model<InvestorProfile>,
    @InjectModel(P2pDevelopmentCredential.name)
    private readonly developmentCredentials: Model<P2pDevelopmentCredential>,
    @InjectModel(AuditLog.name)
    private readonly auditLogs: Model<AuditLog>,
    @InjectModel(FineractClientMapping.name)
    private readonly fineractClients: Model<FineractClientMapping>,
    @InjectModel(SavingsAccount.name)
    private readonly savingsAccounts: Model<SavingsAccount>,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: PasswordHasher,
    @Inject(IDENTITY_PROVIDER)
    private readonly identityProvider: IdentityProviderClient,
    private readonly permissionService: PermissionService,
  ) {}
  isDuplicateKeyError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    );
  }
  async tokenPayloadForKeycloakSubject(keycloakUserId: string) {
    const user = await this.users.findOne({ keycloakUserId }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw this.invalidCredentials();
    }
    const normalizedUser = await this.normalizeCustomerIdentity(user);
    const roles = normalizedUser.roles;
    return {
      actorType: 'APP_USER' as const,
      permissions: this.permissionService.getGrantedPermissions(
        normalizedUser.ekycStatus,
        roles,
      ),
      phoneNumber: normalizedUser.phoneNumber,
      role: normalizedUser.primaryRole,
      roles,
      status: normalizedUser.status,
      sub: normalizedUser.id,
      tokenType: 'access' as const,
    };
  }
  async keycloakTokenResponse(user: UserDocument, tokens: IdentityTokenSet) {
    return {
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      nextAction: this.permissionService.getNextAction(user.ekycStatus),
      refreshExpiresIn: tokens.refreshExpiresIn,
      refreshToken: tokens.refreshToken,
      tokenType: tokens.tokenType,
      user: await this.safeUser(user),
    };
  }
  async safeUser(
    user: UserDocument,
    fineractProvisioned?: boolean,
    fineractSavingsProvisioned?: boolean,
  ) {
    user = await this.normalizeCustomerIdentity(user);
    const isFineractProvisioned =
      fineractProvisioned ??
      Boolean(await this.fineractClients.exists({ userId: user.id }));
    const isSavingsProvisioned =
      fineractSavingsProvisioned ??
      Boolean(await this.savingsAccounts.exists({ userId: user.id }));

    return {
      createdAt: user.createdAt,
      ekycStatus: user.ekycStatus,
      fineractProvisioned: isFineractProvisioned,
      fineractSavingsProvisioned: isSavingsProvisioned,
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
  invalidCredentials(): AppException {
    return new AppException(ErrorCode.INVALID_CREDENTIALS);
  }
  usesDevelopmentIdentity(): boolean {
    return (
      this.config.get<string>('integrations.identityProvider') === 'development'
    );
  }
  async requireCurrentPassword(
    userId: string,
    password: string,
  ): Promise<User> {
    const user = await this.users.findOne({ id: userId }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE')
      throw this.invalidCredentials();

    if (this.usesDevelopmentIdentity()) {
      const credential = await this.developmentCredentials
        .findOne({ userId })
        .select('+passwordHash')
        .exec();
      if (
        !credential ||
        !(await this.passwordHasher.compare(password, credential.passwordHash))
      )
        throw this.invalidCredentials();
      return user;
    }

    const tokens = await this.identityProvider.authenticateUser({
      password,
      phoneNumber: user.phoneNumber,
    });
    if (
      !tokens ||
      !user.keycloakUserId ||
      tokens.subject !== user.keycloakUserId
    )
      throw this.invalidCredentials();
    return user;
  }
  canonicalRole(role: CustomerRoleCode | 'LENDER'): CustomerRoleCode {
    return role === 'LENDER' ? RegistrationRole.INVESTOR : role;
  }
  async normalizeCustomerIdentity(user: UserDocument): Promise<UserDocument> {
    const rawPrimaryRole = user.primaryRole as unknown as string;
    const rawRoles = user.roles as unknown as string[];
    const allowedRoles = new Set(['BORROWER', 'INVESTOR', 'LENDER']);
    if (
      !allowedRoles.has(rawPrimaryRole) ||
      rawRoles.some((role) => !allowedRoles.has(role))
    ) {
      throw this.invalidCredentials();
    }

    const primaryRole = this.canonicalRole(
      rawPrimaryRole as CustomerRoleCode | 'LENDER',
    );
    const roles = Array.from(
      new Set(
        rawRoles.map((role) =>
          this.canonicalRole(role as CustomerRoleCode | 'LENDER'),
        ),
      ),
    );
    if (!roles.includes(primaryRole)) roles.unshift(primaryRole);

    const needsUpdate =
      primaryRole !== rawPrimaryRole ||
      roles.length !== rawRoles.length ||
      roles.some((role, index) => role !== rawRoles[index]);
    if (!needsUpdate) return user;

    await this.users.updateOne(
      { id: user.id },
      { $set: { primaryRole, roles } },
    );
    user.primaryRole = primaryRole;
    user.roles = roles;
    return user;
  }
  resolveRegistrationRoles(input: RegisterDto): {
    primaryRole: RegistrationRole;
    roles: CustomerRoleCode[];
  } {
    if (input.role && input.roles?.length) {
      throw new AppException(ErrorCode.INVALID_REGISTRATION_ROLE, {
        message: 'Send either role or legacy roles, not both',
      });
    }
    if (input.role) return { primaryRole: input.role, roles: [input.role] };
    const legacyRoles = input.roles ?? [];
    if (legacyRoles.length !== 1) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Registration role is required',
      });
    }
    const legacyRole = legacyRoles[0];
    if (!['BORROWER', 'INVESTOR', 'LENDER'].includes(legacyRole)) {
      throw new AppException(ErrorCode.INVALID_REGISTRATION_ROLE);
    }
    const primaryRole = this.canonicalRole(legacyRole) as RegistrationRole;
    return {
      primaryRole,
      roles: [primaryRole],
    };
  }
  async ensureRoleProfiles(
    session: ClientSession,
    userId: string,
    roles: CustomerRoleCode[],
  ): Promise<void> {
    if (roles.includes('BORROWER')) {
      await this.borrowerProfiles.updateOne(
        { userId },
        { $setOnInsert: { id: randomUUID(), userId, creditScore: 500 } },
        { session, upsert: true },
      );
    }
    if (roles.includes('INVESTOR')) {
      await this.investorProfiles.updateOne(
        { userId },
        { $setOnInsert: { id: randomUUID(), userId } },
        { session, upsert: true },
      );
    }
  }
  async audit(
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
