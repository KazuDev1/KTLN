import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { BorrowerProfile } from '@modules/borrower/schemas/borrower-profile.schema';
import {
  normalizeP2pCreditScore,
  P2P_CREDIT_SCORE_MIN,
} from './policies/credit-score.policy';
import { CreditScoreHistory } from './schemas/credit-score-history.schema';

export interface ApplyOverdueTierCreditScoreInput {
  borrowerId: string;
  loanId: string;
  installmentId?: string | null;
  tierId: string;
  /** Negative integer impact from the snapshotted overdue tier. */
  delta: number;
  appliedAt?: Date;
  ruleVersion?: string | null;
}

@Injectable()
export class OverdueCreditScoreService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(BorrowerProfile.name)
    private readonly profiles: Model<BorrowerProfile>,
    @InjectModel(CreditScoreHistory.name)
    private readonly history: Model<CreditScoreHistory>,
  ) {}

  async applyTierTransition(input: ApplyOverdueTierCreditScoreInput): Promise<{
    applied: boolean;
    history: CreditScoreHistory;
  }> {
    if (!Number.isSafeInteger(input.delta) || input.delta > 0) {
      throw new TypeError(
        'Overdue credit score delta must be a non-positive integer',
      );
    }

    const key = { loanId: input.loanId, tierId: input.tierId };
    const appliedAt = input.appliedAt ?? new Date();
    const session = await this.connection.startSession();
    let result: { applied: boolean; history: CreditScoreHistory } | null = null;
    try {
      await session.withTransaction(async () => {
        const existing = await this.history
          .findOne(key)
          .session(session)
          .exec();
        if (existing) {
          result = { applied: false, history: existing };
          return;
        }

        const profile = await this.profiles
          .findOne({ userId: input.borrowerId })
          .select('creditScore')
          .session(session)
          .exec();
        if (!profile) {
          throw new AppException(ErrorCode.BORROWER_PROFILE_NOT_FOUND);
        }

        const previousScore = normalizeP2pCreditScore(profile.creditScore);
        const newScore = Math.max(
          P2P_CREDIT_SCORE_MIN,
          previousScore + input.delta,
        );
        const update = await this.profiles
          .updateOne(
            { userId: input.borrowerId },
            {
              $set: { creditScore: newScore, creditScoreUpdatedAt: appliedAt },
            },
            { session },
          )
          .exec();
        if (update.matchedCount !== 1) {
          throw new AppException(ErrorCode.BORROWER_PROFILE_NOT_FOUND);
        }

        const [entry] = await this.history.create(
          [
            {
              ...key,
              borrowerId: input.borrowerId,
              installmentId: input.installmentId ?? null,
              reason: 'OVERDUE_TIER_CROSSED',
              previousScore,
              delta: newScore - previousScore,
              requestedDelta: input.delta,
              newScore,
              ruleVersion: input.ruleVersion ?? null,
              appliedAt,
            },
          ],
          { session },
        );
        result = { applied: true, history: entry };
      });
      if (!result) {
        throw new Error(
          'Credit score tier transaction did not produce a result',
        );
      }
      return result;
    } catch (error) {
      // A competing worker may win the unique (loanId, tierId) insertion.
      // Its transaction also committed the profile update, so reuse that audit
      // record without applying the score change again.
      if ((error as { code?: number })?.code === 11000) {
        const existing = await this.history.findOne(key).exec();
        if (existing) return { applied: false, history: existing };
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }
}
