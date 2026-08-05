import {
  DevelopmentFineractClient,
  DevelopmentIdentityProviderClient,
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
});
