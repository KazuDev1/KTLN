import { DynamicModule, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DevelopmentFineractClient,
  DevelopmentIdentityProviderClient,
} from './development-adapters.service';
import {
  FineractHttpClient,
  KeycloakIdentityProviderClient,
  RemoteEkycProviderClient,
} from './http-adapters.service';
import { KeycloakAccessTokenService } from './keycloak-access-token.service';
import { ObjectStorageService } from './object-storage.service';
import { CREDIT_SCORING_PORT } from './credit-scoring.port';
import { DevelopmentCreditScoringAdapter } from './development-credit-scoring.adapter';
import { HttpCreditScoringAdapter } from './http-credit-scoring.adapter';
import {
  EKYC_PROVIDER,
  FINERACT_CLIENT,
  IDENTITY_PROVIDER,
} from './integration.types';

@Module({})
export class IntegrationsModule {
  static register(): DynamicModule {
    return {
      exports: [
        IDENTITY_PROVIDER,
        FINERACT_CLIENT,
        EKYC_PROVIDER,
        CREDIT_SCORING_PORT,
        KeycloakAccessTokenService,
        ObjectStorageService,
      ],
      module: IntegrationsModule,
      providers: [
        DevelopmentIdentityProviderClient,
        DevelopmentFineractClient,
        KeycloakIdentityProviderClient,
        KeycloakAccessTokenService,
        FineractHttpClient,
        RemoteEkycProviderClient,
        DevelopmentCreditScoringAdapter,
        HttpCreditScoringAdapter,
        ObjectStorageService,
        {
          inject: [
            ConfigService,
            DevelopmentIdentityProviderClient,
            KeycloakIdentityProviderClient,
          ],
          provide: IDENTITY_PROVIDER,
          useFactory: (
            config: ConfigService,
            development: DevelopmentIdentityProviderClient,
            keycloak: KeycloakIdentityProviderClient,
          ) => {
            return config.get<string>('integrations.identityProvider') ===
              'keycloak'
              ? keycloak
              : development;
          },
        },
        {
          inject: [
            ConfigService,
            DevelopmentFineractClient,
            FineractHttpClient,
          ],
          provide: FINERACT_CLIENT,
          useFactory: (
            config: ConfigService,
            development: DevelopmentFineractClient,
            fineract: FineractHttpClient,
          ) => {
            return config.get<string>('integrations.fineractProvider') ===
              'fineract'
              ? fineract
              : development;
          },
        },
        {
          inject: [RemoteEkycProviderClient],
          provide: EKYC_PROVIDER,
          useFactory: (remote: RemoteEkycProviderClient) => remote,
        },
        {
          inject: [
            ConfigService,
            DevelopmentCreditScoringAdapter,
            HttpCreditScoringAdapter,
          ],
          provide: CREDIT_SCORING_PORT,
          useFactory: (
            config: ConfigService,
            dev: DevelopmentCreditScoringAdapter,
            http: HttpCreditScoringAdapter,
          ) => {
            const provider = config.get<string>(
              'integrations.creditScoringProvider',
            );
            const logger = new Logger('CreditScoringProvider');
            if (provider === 'http') {
              const apiUrl = config.get<string>(
                'integrations.creditScoringApiUrl',
              );
              logger.log(
                `Credit scoring provider: HTTP REAL MODEL (${apiUrl ?? 'unconfigured'})`,
              );
              return http;
            }
            if (provider === 'development') {
              logger.warn('Credit scoring provider: DEVELOPMENT MOCK');
              return dev;
            }
            throw new Error(
              `Unsupported credit scoring provider: ${provider ?? '<unset>'}`,
            );
          },
        },
      ],
    };
  }
}
