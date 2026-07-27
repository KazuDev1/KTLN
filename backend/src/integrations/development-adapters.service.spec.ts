import {
  DevelopmentFineractClient,
  DevelopmentIdentityProviderClient,
  MockEkycProviderClient,
} from './development-adapters.service';

describe('development integration adapters', () => {
  it('reuses identity and Fineract records for retry-safe requests', async () => {
    const identity = new DevelopmentIdentityProviderClient();
    const firstIdentity = await identity.createUser({
      fullName: 'Nguyen Van A',
      password: 'not-stored',
      phoneNumber: '+84399614016',
      roles: ['BORROWER'],
    });
    const secondIdentity = await identity.createUser({
      fullName: 'Nguyen Van A',
      password: 'not-stored',
      phoneNumber: '+84399614016',
      roles: ['BORROWER'],
    });
    expect(secondIdentity.id).toBe(firstIdentity.id);

    const fineract = new DevelopmentFineractClient();
    const firstClient = await fineract.createClient({
      externalId: 'user-1',
      fullName: 'Nguyen Van A',
      phoneNumber: '+84399614016',
    });
    const secondClient = await fineract.createClient({
      externalId: 'user-1',
      fullName: 'Nguyen Van A',
      phoneNumber: '+84399614016',
    });
    expect(secondClient.id).toBe(firstClient.id);
  });

  it('returns typed, non-sensitive mock OCR and liveness results', async () => {
    const provider = new MockEkycProviderClient();
    const session = await provider.createVerificationSession('user-1');
    const extracted = await provider.extractDocumentData({
      backDocumentReference: 'secure://back',
      frontDocumentReference: 'secure://front',
      providerSessionId: session.providerSessionId,
    });
    const liveness = await provider.submitLiveness({
      providerSessionId: session.providerSessionId,
      selfieReference: 'secure://selfie',
    });

    expect(extracted.fullName).toBe('NGUYEN VAN A');
    expect(liveness).toEqual({ faceMatchScore: 0.98, passed: true });
  });
});
