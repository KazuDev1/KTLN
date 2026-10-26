import { Injectable } from '@nestjs/common';
import {
  AiScoringResult,
  CreditScoringPort,
  LoanRiskPredictionInput,
} from './credit-scoring.port';

@Injectable()
export class DevelopmentCreditScoringAdapter implements CreditScoringPort {

  async scoreLoan(
    _loanId: string,
    _input: LoanRiskPredictionInput,
  ): Promise<AiScoringResult> {

    void _loanId;
    void _input;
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
