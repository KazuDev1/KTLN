import { Injectable } from '@nestjs/common';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import type {
  AiScoringResult,
  CreditScoringPort,
  LoanRiskPredictionInput,
} from './credit-scoring.port';

/** Provider used when scoring is intentionally paused by configuration. */
@Injectable()
export class DisabledCreditScoringAdapter implements CreditScoringPort {
  scoreLoan(
    loanId: string,
    input: LoanRiskPredictionInput,
  ): Promise<AiScoringResult> {
    void loanId;
    void input;
    return Promise.reject(
      new AppException(ErrorCode.AI_SCORING_UNAVAILABLE, {
        details: { failureCategory: 'AI_DISABLED' },
      }),
    );
  }
}
