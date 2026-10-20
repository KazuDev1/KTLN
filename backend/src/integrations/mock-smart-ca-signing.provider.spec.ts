import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { MockSmartCaSigningProvider } from './mock-smart-ca-signing.provider';
import { VnptSmartCaSigningProvider } from './smart-ca-signing.provider';

describe('MockSmartCaSigningProvider', () => {
  const input = {
    action: 'LOAN_APPLICATION_SIGN' as const,
    borrowerId: 'borrower-1',
    contractId: 'contract-1',
    contractHash: 'hash-v1',
    contractVersion: 1,
    loanId: 'loan-1',
  };

  it('requires explicit confirmation and does not issue a certificate', async () => {
    const provider = new MockSmartCaSigningProvider();
    const transaction = await provider.createSigningTransaction(input);
    expect(transaction.status).toBe('PENDING_USER_CONFIRMATION');
    expect(transaction.certificateStatus).toBe('NOT_AVAILABLE_IN_MOCK');
    expect(transaction.certificateSerial).toBeNull();
    const signed = await provider.confirmSigningTransaction(
      transaction.providerTransactionId,
    );
    expect(signed.status).toBe('SIGNED');
    expect(signed.signatureValueReference).toMatch(/^mock-signature-/);
  });

  it('is idempotent after confirmation', async () => {
    const provider = new MockSmartCaSigningProvider();
    const transaction = await provider.createSigningTransaction(input);
    const first = await provider.confirmSigningTransaction(
      transaction.providerTransactionId,
    );
    const second = await provider.confirmSigningTransaction(
      transaction.providerTransactionId,
    );
    expect(second.signedAt).toEqual(first.signedAt);
    expect(second.signatureValueReference).toBe(first.signatureValueReference);
  });

  it('rejects unknown provider transactions', async () => {
    const provider = new MockSmartCaSigningProvider();
    await expect(
      provider.confirmSigningTransaction('missing'),
    ).rejects.toMatchObject({ code: ErrorCode.SMART_CA_TRANSACTION_NOT_FOUND });
  });

  it('fails closed until the real VNPT contract and credentials are configured', async () => {
    const http = {
      postJson: jest
        .fn()
        .mockRejectedValue(new AppException(ErrorCode.SMART_CA_NOT_CONFIGURED)),
    };
    const provider = new VnptSmartCaSigningProvider(
      {
        get: jest.fn().mockReturnValue('development'),
      } as any,
      http as any,
    );
    await expect(
      provider.createSigningTransaction({
        ...input,
        accessToken: 'test-access-token',
        credentialId: 'test-credential',
        refTranId: 'test-reference',
        documents: [{ name: 'contract.pdf', dataBase64: 'JVBERi0xLjQ=' }],
      }),
    ).rejects.toMatchObject({ code: ErrorCode.SMART_CA_NOT_CONFIGURED });
    expect(http.postJson).toHaveBeenCalledWith(
      '/csc/signature/sign',
      expect.objectContaining({ credentialId: 'test-credential' }),
      'test-access-token',
      expect.objectContaining({ correlationId: 'test-reference' }),
    );
  });
});
