export interface CreateIdentityUserInput {
  fullName: string;
  password: string;
  phoneNumber: string;
  roles: string[];
}

export interface IdentityUser {
  id: string;
  phoneNumber: string;
}

export interface IdentityTokenSet {
  accessToken: string;
  expiresIn: number;
  refreshExpiresIn: number;
  refreshToken: string;
  subject: string;
  tokenType: string;
}

export interface IdentityProviderClient {
  authenticateUser(input: {
    password: string;
    phoneNumber: string;
  }): Promise<IdentityTokenSet | null>;
  createUser(input: CreateIdentityUserInput): Promise<IdentityUser>;
  disableUser(userId: string): Promise<void>;
  findUserByPhone(phoneNumber: string): Promise<IdentityUser | null>;
  logout(refreshToken: string): Promise<void>;
  logoutAllSessions(userId: string): Promise<void>;
  refreshUserToken(refreshToken: string): Promise<IdentityTokenSet | null>;
}

export interface CreateFineractClientInput {
  dateOfBirth?: Date;
  externalId: string;
  fullName: string;
  phoneNumber: string;
}

export interface FineractClient {
  activatedAt?: Date | null;
  accountNo?: string;
  externalId?: string;
  id: string;
  officeId?: number | null;
  status?: string | null;
}

export interface FineractSavingsProduct {
  id: string;
  name: string;
}

export interface FineractSavingsAccount {
  id: string;
  productId: string;
}

export interface FineractClientApi {
  activateClient(clientId: string): Promise<FineractClient>;
  createSavingsAccount(input: {
    clientId: string;
    productId: string;
  }): Promise<FineractSavingsAccount>;
  createClient(input: CreateFineractClientInput): Promise<FineractClient>;
  findClientByExternalId(externalId: string): Promise<FineractClient | null>;
  findSavingsAccount(
    clientId: string,
    productId: string,
  ): Promise<FineractSavingsAccount | null>;
  listSavingsProducts(): Promise<FineractSavingsProduct[]>;
}

export interface EkycProviderSession {
  expiresAt: Date;
  providerReferenceId: string;
  providerSessionId: string;
}

export interface ExtractedEkycData {
  citizenId: string;
  dateOfBirth: Date;
  fullName: string;
  gender: string;
  issueDate: Date;
  issuePlace: string;
  nationality: string;
  permanentAddress: string;
}

export interface EkycProviderClient {
  createVerificationSession(
    userReference: string,
  ): Promise<EkycProviderSession>;
  extractDocumentData(input: {
    backDocumentReference: string;
    frontDocumentReference: string;
    providerSessionId: string;
  }): Promise<ExtractedEkycData>;
  submitLiveness(input: {
    providerSessionId: string;
    selfieReference: string;
  }): Promise<{ faceMatchScore: number; passed: boolean }>;
  submitVerification(
    providerSessionId: string,
  ): Promise<'PENDING' | 'MANUAL_REVIEW'>;
}

export const IDENTITY_PROVIDER = Symbol('IDENTITY_PROVIDER');
export const FINERACT_CLIENT = Symbol('FINERACT_CLIENT');
export const EKYC_PROVIDER = Symbol('EKYC_PROVIDER');
