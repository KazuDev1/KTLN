import { model } from 'mongoose';
import { toFundedContractResponse } from './funded-contract-response.mapper';
import { Contract, ContractSchema } from './schemas/contract.schema';

const project = toFundedContractResponse;

function fixture(overrides: Partial<Contract> = {}): Contract {
  return Object.assign(
    new Contract(),
    {
      id: 'contract-fixture',
      loanId: 'loan-fixture',
      userId: 'borrower-fixture',
      version: 2,
      status: 'PENDING',
      documentHash: 'document-hash',
      signatureMethod: null,
      createdAt: new Date('2026-10-23T00:00:00Z'),
    },
    overrides,
  );
}

describe('funded contract public response characterization', () => {
  it('preserves exact keys, nulls and legacy defaults', () => {
    expect(project(fixture())).toEqual({
      id: 'contract-fixture',
      contractNumber: 'contract-fixture',
      loanId: 'loan-fixture',
      version: 2,
      amount: '0',
      termMonths: 0,
      currency: 'VND',
      status: 'PENDING',
      signatureMethod: null,
      signedAt: null,
      signedByUserId: 'borrower-fixture',
      documentHash: 'document-hash',
      finalizedAt: null,
      borrowerAcceptance: null,
      investorAcceptances: [],
      createdAt: new Date('2026-10-23T00:00:00Z'),
    });
  });

  it('preserves decimal strings and supplied falsy terms without reinterpreting them', () => {
    const value = fixture({
      referenceCode: '',
      termsSnapshot: {
        amount: '9007199254740993.25',
        termMonths: '12',
        currency: '',
      },
    });
    const result = project(value);
    expect(result.amount).toBe('9007199254740993.25');
    expect(result.termMonths).toBe(12);
    expect(result.currency).toBe('');
    expect(result.contractNumber).toBe('');
  });

  it('retains existing legacy coercion rather than adding new validation', () => {
    const result = project(
      fixture({
        termsSnapshot: {
          amount: { legacy: true },
          currency: { legacy: true },
          termMonths: 'invalid',
        },
      }),
    );
    expect(result.amount).toBe('[object Object]');
    expect(result.currency).toBe('[object Object]');
    expect(result.termMonths).toBeNaN();
  });

  it.each(['SMART_CA', 'HANDWRITTEN', null])(
    'preserves acceptance precedence for %s',
    (verificationMethod) => {
      const signedAt = new Date('2026-10-20T00:00:00Z');
      const value = fixture({
        signedAt: new Date('2026-10-21T00:00:00Z'),
        signedByUserId: 'other-signer',
        signatureMethod: 'SMART_CA',
        borrowerAcceptance: {
          signatureId: 'signature-fixture',
          sourceDocumentId: 'offer-fixture',
          sourceDocumentVersion: 1,
          sourceDocumentHash: 'offer-hash',
          signedAt,
          verificationMethod,
          verificationReference: 'verification-fixture',
          signatureHash: 'private-hash',
          signatureObjectKey: 'private-key',
        },
      });
      const result = project(value);
      expect(result.signatureMethod).toBe(
        verificationMethod === 'SMART_CA' ? 'SMART_CA' : 'HANDWRITTEN',
      );
      expect(result.signedAt).toBe(signedAt);
      expect(result.signedByUserId).toBe('borrower-fixture');
      expect(result.borrowerAcceptance).toEqual({
        signatureId: 'signature-fixture',
        sourceDocumentId: 'offer-fixture',
        sourceDocumentVersion: 1,
        sourceDocumentHash: 'offer-hash',
        signedAt,
        verificationMethod,
        verificationReference: 'verification-fixture',
      });
      expect(value.borrowerAcceptance?.signatureHash).toBe('private-hash');
    },
  );

  it('preserves investor order and fields while stripping only private signature references', () => {
    const acceptedAt = new Date('2026-10-20T00:00:00Z');
    const acceptances = ['B', 'A'].map((id) => ({
      acceptanceId: id,
      investmentId: `investment-${id}`,
      investorId: `investor-${id}`,
      displayName: `Fixture ${id}`,
      amount: 123,
      currency: 'VND',
      acceptedAt,
      verificationMethod: 'SMART_OTP',
      verificationReference: null,
      signatureHash: 'private-hash',
      signatureObjectKey: 'private-key',
    }));
    const value = fixture({ investorAcceptancesSnapshot: acceptances });
    const result = project(value);
    expect(result.investorAcceptances.map((item) => item.acceptanceId)).toEqual(
      ['B', 'A'],
    );
    expect(result.investorAcceptances[0]).toEqual({
      acceptanceId: 'B',
      investmentId: 'investment-B',
      investorId: 'investor-B',
      displayName: 'Fixture B',
      amount: 123,
      currency: 'VND',
      acceptedAt,
      verificationMethod: 'SMART_OTP',
      verificationReference: null,
    });
    expect(JSON.stringify(result)).not.toContain('private-');
    expect(value.investorAcceptancesSnapshot[0].signatureObjectKey).toBe(
      'private-key',
    );
  });

  it('works with an offline hydrated Mongoose document', () => {
    const ContractModel = model(
      'FundedResponseCharacterization',
      ContractSchema,
    );
    const value = new ContractModel(
      fixture({
        referenceCode: 'HD-fixture',
        termsSnapshot: { amount: '123.45', termMonths: 6 },
      }),
    );
    const result = project(value);
    expect(result.contractNumber).toBe('HD-fixture');
    expect(result.amount).toBe('123.45');
    expect(result.termMonths).toBe(6);
    expect(result).not.toHaveProperty('_id');
  });
});
