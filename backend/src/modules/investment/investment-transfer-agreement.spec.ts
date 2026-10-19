import { buildInvestmentTransferAgreement } from './investment-transfer-agreement';

describe('investment transfer agreement snapshot', () => {
  it('captures parties, price, ownership rights, acceptance evidence, and an integrity hash', () => {
    const agreement = buildInvestmentTransferAgreement({
      transferId: 'transfer-1',
      exitRequestId: 'exit-1',
      loanId: 'loan-1',
      loanReferenceCode: 'LN-001',
      investmentId: 'investment-1',
      fromInvestorId: 'seller-1',
      toInvestorId: 'buyer-1',
      principalTransferred: 22_000_000,
      transferPrice: 22_000_000,
      currency: 'VND',
      effectiveAt: new Date('2026-10-03T12:00:00.000Z'),
      sellerAcceptance: {
        acceptedAt: new Date('2026-10-03T11:00:00.000Z'),
        termsVersion: 'INVESTOR_TRANSFER_MVP_V1',
        termsHash: 'seller-hash',
        securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP',
        verificationReference: 'seller-verification-1',
      },
      buyerAcceptance: {
        acceptedAt: new Date('2026-10-03T11:30:00.000Z'),
        termsVersion: 'INVESTOR_TRANSFER_MVP_V1',
        termsHash: 'buyer-hash',
        securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP',
        verificationReference: 'buyer-verification-1',
      },
      paymentMovementId: 'payment-movement-1',
      payoutMovementId: 'payout-movement-1',
    });

    expect(agreement).toMatchObject({
      agreementType: 'INVESTMENT_TRANSFER_AGREEMENT',
      transferId: 'transfer-1',
      loanReferenceCode: 'LN-001',
      fromInvestorId: 'seller-1',
      toInvestorId: 'buyer-1',
      principalTransferred: 22_000_000,
      transferPrice: 22_000_000,
      futureRepaymentOwnerInvestorId: 'buyer-1',
      historicalPayoutOwnerInvestorId: 'seller-1',
      borrowerObligationChanged: false,
      paymentMovementId: 'payment-movement-1',
      payoutMovementId: 'payout-movement-1',
      buyerAcceptance: { verificationReference: 'buyer-verification-1' },
    });
    expect(agreement.agreementHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(agreement)).not.toContain('transactionPin');
    expect(JSON.stringify(agreement)).not.toContain('smartOtp');
  });
});
