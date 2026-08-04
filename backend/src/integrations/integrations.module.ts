import { DynamicModule, Module } from '@nestjs/common';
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
      ],
    };
  }
}
