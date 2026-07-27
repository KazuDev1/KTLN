import { DynamicModule, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DevelopmentFineractClient,
  DevelopmentIdentityProviderClient,
  MockEkycProviderClient,
} from './development-adapters.service';
import {
  FineractHttpClient,
  KeycloakIdentityProviderClient,
  RemoteEkycProviderClient,
} from './http-adapters.service';
import {
  EKYC_PROVIDER,
  FINERACT_CLIENT,
  IDENTITY_PROVIDER,
} from './integration.types';

@Module({})
export class IntegrationsModule {
  static register(): DynamicModule {
    return {
      exports: [IDENTITY_PROVIDER, FINERACT_CLIENT, EKYC_PROVIDER],
      module: IntegrationsModule,
      providers: [
        DevelopmentIdentityProviderClient,
        DevelopmentFineractClient,
        MockEkycProviderClient,
        KeycloakIdentityProviderClient,
        FineractHttpClient,
        RemoteEkycProviderClient,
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
          inject: [
            ConfigService,
            MockEkycProviderClient,
            RemoteEkycProviderClient,
          ],
          provide: EKYC_PROVIDER,
          useFactory: (
            config: ConfigService,
            mock: MockEkycProviderClient,
            remote: RemoteEkycProviderClient,
          ) => {
            return config.get<string>('integrations.ekycProvider') === 'mock'
              ? mock
              : remote;
          },
        },
      ],
    };
  }
}
