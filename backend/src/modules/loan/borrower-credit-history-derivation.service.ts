import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Loan } from './schemas/loan.schema';

export type CreditHistoryInputSource =
  | 'INTERNAL_CREDIT_HISTORY'
  | 'MODEL_MINIMUM_FALLBACK';

export interface BorrowerCreditHistoryDerivation {
  source: CreditHistoryInputSource;
  years: number;
}

const MODEL_MINIMUM_CREDIT_HISTORY_YEARS = 2;

/**
 * Derives the model's credit-history feature exclusively from P2P records.
 * It deliberately does not contact Fineract or use registration/profile dates:
 * an actual disbursement is the first trustworthy internal credit activity.
 */
@Injectable()
export class BorrowerCreditHistoryDerivationService {
  constructor(@InjectModel(Loan.name) private readonly loans: Model<Loan>) {}

  async derive(
    borrowerId: string,
    asOf: Date = new Date(),
  ): Promise<BorrowerCreditHistoryDerivation> {
    const earliestActivity = await this.loans
      .findOne({
        actualDisbursementDate: { $ne: null, $lte: asOf },
        borrowerId,
      })
      .select('actualDisbursementDate -_id')
      .sort({ actualDisbursementDate: 1 })
      .lean()
      .exec();

    const startedAt = earliestActivity?.actualDisbursementDate;
    if (!(startedAt instanceof Date) || Number.isNaN(startedAt.getTime())) {
      return {
        source: 'MODEL_MINIMUM_FALLBACK',
        years: MODEL_MINIMUM_CREDIT_HISTORY_YEARS,
      };
    }

    return {
      source: 'INTERNAL_CREDIT_HISTORY',
      years: Math.max(
        this.completedUtcYears(startedAt, asOf),
        MODEL_MINIMUM_CREDIT_HISTORY_YEARS,
      ),
    };
  }

  private completedUtcYears(start: Date, end: Date): number {
    let years = end.getUTCFullYear() - start.getUTCFullYear();
    const anniversaryReached =
      end.getUTCMonth() > start.getUTCMonth() ||
      (end.getUTCMonth() === start.getUTCMonth() &&
        end.getUTCDate() >= start.getUTCDate());
    if (!anniversaryReached) years -= 1;
    return Math.max(0, years);
  }
}
