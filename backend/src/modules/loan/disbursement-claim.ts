import type { Model } from 'mongoose';
import type { Loan } from './schemas/loan.schema';

export function claimDisbursement(loans: Model<Loan>, id: string) {
  const staleThreshold = new Date(Date.now() - 60000);
  return loans
    .findOneAndUpdate(
      {
        id,
        $or: [
          { fineractDisbursementStatus: null },
          { fineractDisbursementStatus: 'FAILED' },
          { fineractDisbursementStatus: 'RECONCILIATION_REQUIRED' },
          {
            fineractDisbursementStatus: 'DISBURSING',
            fineractDisbursementAttemptAt: { $lt: staleThreshold },
          },
        ],
      },
      {
        $set: {
          fineractDisbursementStatus: 'DISBURSING',
          fineractDisbursementAttemptAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    )
    .exec();
}
