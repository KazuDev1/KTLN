import {
  Inject,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';
import { ErrorCode } from '@common/constants/error-code.constant';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { USER_REPOSITORY } from '@modules/users/repositories/user.repository.interface';
import type { UserRepository } from '@modules/users/repositories/user.repository.interface';
import { toUserResponse } from '@modules/users/mappers/user-response.mapper';
import type { User } from '@modules/users/user.types';
import { LoginDto } from './dto/login.dto';
import { AuthTokenResponseDto } from './dto/auth-token-response.dto';
import { TokenPayload } from './interfaces/token-payload.interface';
import { KeycloakAccessTokenService } from '@integrations/keycloak-access-token.service';
import { P2pAuthService } from '@modules/p2p-auth/p2p-auth.service';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly keycloakAccessTokens: KeycloakAccessTokenService,
    private readonly p2pAuthService: P2pAuthService,
    @Inject(PASSWORD_HASHER)
    private readonly passwordHasher: PasswordHasher,
    @Inject(USER_REPOSITORY)
    private readonly userRepository: UserRepository,
  ) {}

  async login(
    input: LoginDto & { email: string },
  ): Promise<AuthTokenResponseDto> {
    const user = await this.userRepository.findByEmail(input.email);

    if (!user) {
      throw new UnauthorizedException({
        error: ErrorCode.AUTH_INVALID_CREDENTIALS,
        message: 'Invalid email or password',
      });
    }

    this.assertUserCanAuthenticate(user);

    const passwordMatches = await this.passwordHasher.compare(
      input.password,
      user.passwordHash,
    );

    if (!passwordMatches) {
      throw new UnauthorizedException({
        error: ErrorCode.AUTH_INVALID_CREDENTIALS,
        message: 'Invalid email or password',
      });
    }

    return this.issueTokenPair(user);
  }

  async refresh(refreshToken: string): Promise<AuthTokenResponseDto> {
    let payload: TokenPayload;

    try {
      payload = await this.jwtService.verifyAsync<TokenPayload>(refreshToken);
    } catch {
      throw new UnauthorizedException({
        error: ErrorCode.AUTH_REFRESH_TOKEN_INVALID,
        message: 'Refresh token is invalid',
      });
    }

    if (payload.tokenType !== 'refresh') {
      throw new UnauthorizedException({
        error: ErrorCode.AUTH_REFRESH_TOKEN_INVALID,
        message: 'Refresh token is invalid',
      });
    }

    const user = await this.userRepository.findById(payload.sub);

    if (!user) {
      throw new UnauthorizedException({
        error: ErrorCode.AUTH_REFRESH_TOKEN_INVALID,
        message: 'Refresh token is invalid',
      });
    }

    this.assertUserCanAuthenticate(user);

    const matchingToken = await this.findMatchingRefreshToken(
      user,
      refreshToken,
    );

    if (!matchingToken) {
      throw new UnauthorizedException({
        error: ErrorCode.AUTH_REFRESH_TOKEN_INVALID,
        message: 'Refresh token is invalid',
      });
    }

    await this.userRepository.revokeRefreshToken(user.id, matchingToken.id);

    return this.issueTokenPair(user);
  }

  async validateAccessToken(token: string): Promise<TokenPayload> {
    if (this.config.get<string>('integrations.identityProvider') === 'keycloak') {
      const claims = await this.keycloakAccessTokens.verifyAccessToken(token);
      return this.p2pAuthService.tokenPayloadForKeycloakSubject(claims.sub);
    }
    try {
      const payload = await this.jwtService.verifyAsync<TokenPayload>(token);

      if (
        payload.tokenType !== 'access' &&
        payload.tokenType !== 'p2p_access'
      ) {
        throw new Error('Invalid token type');
      }

      return payload;
    } catch {
      throw new UnauthorizedException({
        error: ErrorCode.AUTH_TOKEN_INVALID,
        message: 'Access token is invalid',
      });
    }
  }

  private assertUserCanAuthenticate(user: User): void {
    if (user.status === 'LOCKED') {
      throw new ForbiddenException({
        error: ErrorCode.AUTH_USER_LOCKED,
        message: 'User is locked',
      });
    }

    if (user.status === 'INACTIVE') {
      throw new ForbiddenException({
        error: ErrorCode.AUTH_USER_INACTIVE,
        message: 'User is inactive',
      });
    }
  }

  private async findMatchingRefreshToken(user: User, refreshToken: string) {
    const activeTokens = user.refreshTokens.filter(
      (token) => !token.revokedAt && token.expiresAt.getTime() > Date.now(),
    );

    for (const token of activeTokens) {
      if (await this.passwordHasher.compare(refreshToken, token.tokenHash)) {
        return token;
      }
    }

    return null;
  }

  private async issueTokenPair(user: User): Promise<AuthTokenResponseDto> {
    const accessPayload: TokenPayload = {
      email: user.email,
      permissions: user.permissions,
      roles: user.roles,
      sub: user.id,
      tokenType: 'access',
    };
    const refreshPayload: TokenPayload = {
      ...accessPayload,
      tokenType: 'refresh',
    };
    const accessToken = await this.jwtService.signAsync(accessPayload, {
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    });
    const refreshToken = await this.jwtService.signAsync(refreshPayload, {
      expiresIn: REFRESH_TOKEN_TTL_SECONDS,
      jwtid: randomUUID(),
    });

    await this.userRepository.addRefreshToken(user.id, {
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      id: randomUUID(),
      tokenHash: await this.passwordHasher.hash(refreshToken),
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: toUserResponse(user),
    };
  }
}
