import { createHash } from 'crypto';
import type { Investment } from './schemas/investment.schema';
import type { Contract } from '@modules/contract/schemas/contract.schema';

export function investorAcceptanceHash(
  investment: Investment,
  offer: Contract,
  acceptedAt: Date,
  signatureHash?: string,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        amount: investment.amount.toString(),
        investorId: investment.investorId,
        loanId: investment.loanId,
        loanOfferHash: offer.documentHash,
        loanOfferId: offer.id,
        loanOfferVersion: offer.version,
        investmentId: investment.id,
        acceptedAt: acceptedAt.toISOString(),
        ...(signatureHash ? { signatureHash } : {}),
      }),
    )
    .digest('hex');
}
