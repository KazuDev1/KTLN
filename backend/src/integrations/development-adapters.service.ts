import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  CreateFineractClientInput,
  CreateIdentityUserInput,
  EkycProviderClient,
  EkycProviderSession,
  ExtractedEkycData,
  FineractClient,
  FineractClientApi,
  IdentityProviderClient,
  IdentityUser,
} from './integration.types';

@Injectable()
export class DevelopmentIdentityProviderClient implements IdentityProviderClient {
  private readonly usersByPhone = new Map<string, IdentityUser>();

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
}

@Injectable()
export class DevelopmentFineractClient implements FineractClientApi {
  private readonly clients = new Map<string, FineractClient>();

  createClient(input: CreateFineractClientInput): Promise<FineractClient> {
    const existing = this.clients.get(input.externalId);
    if (existing) {
      return Promise.resolve(existing);
    }

    const client = {
      accountNo: `DEV-${input.externalId.slice(0, 8)}`,
      id: `dev-fineract-${randomUUID()}`,
    };
    this.clients.set(input.externalId, client);
    return Promise.resolve(client);
  }

  findClientByExternalId(externalId: string): Promise<FineractClient | null> {
    return Promise.resolve(this.clients.get(externalId) ?? null);
  }
}

@Injectable()
export class MockEkycProviderClient implements EkycProviderClient {
  createVerificationSession(
    userReference: string,
  ): Promise<EkycProviderSession> {
    void userReference;
    return Promise.resolve({
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      providerReferenceId: `mock-ref-${randomUUID()}`,
      providerSessionId: `mock-ekyc-${randomUUID()}`,
    });
  }

  extractDocumentData(input: {
    backDocumentReference: string;
    frontDocumentReference: string;
    providerSessionId: string;
  }): Promise<ExtractedEkycData> {
    void input;
    return Promise.resolve({
      citizenId: '012345678901',
      dateOfBirth: new Date('1995-05-20T00:00:00.000Z'),
      fullName: 'NGUYEN VAN A',
      gender: 'MALE',
      issueDate: new Date('2021-01-15T00:00:00.000Z'),
      issuePlace: 'Cục Cảnh sát QLHC về TTXH',
      nationality: 'Việt Nam',
      permanentAddress: 'Hà Nội, Việt Nam',
    });
  }

  submitLiveness(input: {
    providerSessionId: string;
    selfieReference: string;
  }): Promise<{ faceMatchScore: number; passed: boolean }> {
    void input;
    return Promise.resolve({ faceMatchScore: 0.98, passed: true });
  }

  submitVerification(providerSessionId: string): Promise<'PENDING'> {
    void providerSessionId;
    return Promise.resolve('PENDING');
  }
}
