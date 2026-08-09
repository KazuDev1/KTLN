import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  CreateFineractClientInput,
  CreateIdentityUserInput,
  FineractClient,
  FineractClientApi,
  FineractSavingsAccount,
  FineractSavingsProduct,
  IdentityProviderClient,
  IdentityTokenSet,
  IdentityUser,
} from './integration.types';

@Injectable()
export class DevelopmentIdentityProviderClient implements IdentityProviderClient {
  private readonly usersByPhone = new Map<string, IdentityUser>();

  authenticateUser(): Promise<IdentityTokenSet | null> {
    // Development credentials are verified by AuthService, never here.
    return Promise.resolve(null);
  }

  createUser(input: CreateIdentityUserInput): Promise<IdentityUser> {
    const existing = this.usersByPhone.get(input.phoneNumber);
    if (existing) {
      return Promise.resolve(existing);
    }

    const user = {
      id: `dev-keycloak-${randomUUID()}`,
      phoneNumber: input.phoneNumber,
    };
    this.usersByPhone.set(input.phoneNumber, user);
    return Promise.resolve(user);
  }

  disableUser(userId: string): Promise<void> {
    void userId;
    return Promise.resolve();
  }

  findUserByPhone(phoneNumber: string): Promise<IdentityUser | null> {
    return Promise.resolve(this.usersByPhone.get(phoneNumber) ?? null);
  }

  logout(): Promise<void> {
    return Promise.resolve();
  }

  logoutAllSessions(): Promise<void> {
    return Promise.resolve();
  }

  refreshUserToken(): Promise<IdentityTokenSet | null> {
    return Promise.resolve(null);
  }

  resetPassword(): Promise<void> {
    return Promise.resolve();
  }
}

@Injectable()
export class DevelopmentFineractClient implements FineractClientApi {
  private readonly clients = new Map<string, FineractClient>();
  private readonly savingsAccounts = new Map<string, FineractSavingsAccount>();
  private readonly savingsProducts: FineractSavingsProduct[] = [
    { id: 'dev-default-savings-product', name: 'Development Savings' },
  ];

  activateClient(clientId: string): Promise<FineractClient> {
    for (const [externalId, client] of this.clients) {
      if (client.id === clientId) {
        const activated = {
          ...client,
          activatedAt: client.activatedAt ?? new Date(),
          status: 'ACTIVE',
        };
        this.clients.set(externalId, activated);
        return Promise.resolve(activated);
      }
    }
    return Promise.reject(
      new Error('Development Fineract client was not found'),
    );
  }

  createSavingsAccount(input: {
    clientId: string;
    productId: string;
  }): Promise<FineractSavingsAccount> {
    const key = `${input.clientId}:${input.productId}`;
    const existing = this.savingsAccounts.get(key);
    if (existing) return Promise.resolve(existing);

    const account = {
      id: `dev-savings-${randomUUID()}`,
      productId: input.productId,
    };
    this.savingsAccounts.set(key, account);
    return Promise.resolve(account);
  }

  createClient(input: CreateFineractClientInput): Promise<FineractClient> {
    const existing = this.clients.get(input.externalId);
    if (existing) {
      return Promise.resolve(existing);
    }

    const client = {
      accountNo: `DEV-${input.externalId.slice(0, 8)}`,
      activatedAt: null,
      externalId: input.externalId,
      id: `dev-fineract-${randomUUID()}`,
      officeId: 1,
      status: 'PENDING',
    };
    this.clients.set(input.externalId, client);
    return Promise.resolve(client);
  }

  findClientByExternalId(externalId: string): Promise<FineractClient | null> {
    return Promise.resolve(this.clients.get(externalId) ?? null);
  }

  findSavingsAccount(
    clientId: string,
    productId: string,
  ): Promise<FineractSavingsAccount | null> {
    return Promise.resolve(
      this.savingsAccounts.get(`${clientId}:${productId}`) ?? null,
    );
  }

  listSavingsProducts(): Promise<FineractSavingsProduct[]> {
    return Promise.resolve(this.savingsProducts);
  }
}
