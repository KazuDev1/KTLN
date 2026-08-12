import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

export interface KeycloakAccessTokenClaims {
  azp?: string;
  sub: string;
}

@Injectable()
export class KeycloakAccessTokenService {
  private jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

  constructor(private readonly config: ConfigService) {}

  async verifyAccessToken(token: string): Promise<KeycloakAccessTokenClaims> {
    const { payload } = await jwtVerify(token, this.remoteJwks(), {
      algorithms: ['RS256'],
      issuer: this.issuer(),
    }).catch(() => {
      throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    });

    const subject = typeof payload.sub === 'string' ? payload.sub : null;
    const authorizedParty =
      typeof payload.azp === 'string' ? payload.azp : null;
    if (!subject || authorizedParty !== this.required('KEYCLOAK_CLIENT_ID')) {
      throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    }
    return { azp: authorizedParty, sub: subject };
  }

  private remoteJwks() {
    if (!this.jwks) {
      this.jwks = createRemoteJWKSet(
        new URL(`${this.issuer()}/protocol/openid-connect/certs`),
      );
    }
    return this.jwks;
  }

  private issuer(): string {
    const configuredIssuer = process.env.KEYCLOAK_ISSUER?.replace(/\/$/, '');
    if (configuredIssuer) return configuredIssuer;
    return `${this.required('KEYCLOAK_BASE_URL').replace(/\/$/, '')}/realms/${encodeURIComponent(this.required('KEYCLOAK_REALM'))}`;
  }

  private required(key: string): string {
    const value = process.env[key];
    if (!value) {
      throw new AppException(ErrorCode.KEYCLOAK_UNAVAILABLE, {
        message: `Missing ${key}`,
      });
    }
    return value;
  }
}
