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

export interface IdentityProviderClient {
  createUser(input: CreateIdentityUserInput): Promise<IdentityUser>;
  disableUser(userId: string): Promise<void>;
  findUserByPhone(phoneNumber: string): Promise<IdentityUser | null>;
}

export interface CreateFineractClientInput {
  dateOfBirth?: Date;
  externalId: string;
  fullName: string;
  phoneNumber: string;
}

export interface FineractClient {
  accountNo?: string;
  id: string;
}

export interface FineractClientApi {
  createClient(input: CreateFineractClientInput): Promise<FineractClient>;
  findClientByExternalId(externalId: string): Promise<FineractClient | null>;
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
