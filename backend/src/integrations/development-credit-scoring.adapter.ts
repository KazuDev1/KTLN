import { Injectable, Logger } from '@nestjs/common';
import {
  AiScoringResult,
  CreditScoringPort,
  LoanRiskPredictionInput,
} from './credit-scoring.port';

@Injectable()
export class DevelopmentCreditScoringAdapter implements CreditScoringPort {
  private readonly logger = new Logger(DevelopmentCreditScoringAdapter.name);

  async scoreLoan(
    loanId: string,
    input: LoanRiskPredictionInput,
  ): Promise<AiScoringResult> {
    this.logger.log(
      `[Development Mock] Scoring loan ${loanId} with validated risk input ` +
        `(intent=${input.loanIntent}, amount=${input.loanAmountVnd})`,
    );

    // Simulate network delay
    await new Promise((resolve) => setTimeout(resolve, 1500));

    // Deterministic mock values required for Phase 06
    return {
      score: 450,
      probabilityOfDefault: 0.08,
      riskLevel: 'LOW',
      recommendation:
        'Development-only deterministic result. Continue staff review; do not make an automatic decision.',
      modelVersion: 'dev-mock-v1',
      predictedStatus: 0,
    };
  }
}
