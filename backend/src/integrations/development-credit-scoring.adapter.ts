import { Injectable, Logger } from '@nestjs/common';
import { AiScoringResult, CreditScoringPort } from './credit-scoring.port';

@Injectable()
export class DevelopmentCreditScoringAdapter implements CreditScoringPort {
  private readonly logger = new Logger(DevelopmentCreditScoringAdapter.name);

  async scoreLoan(loanId: string, features: any): Promise<AiScoringResult> {
    this.logger.log(
      `[Development Mock] Scoring Loan ${loanId} with features: ${JSON.stringify(features)}`,
    );

    // Simulate network delay
    await new Promise((resolve) => setTimeout(resolve, 1500));

    // Deterministic mock values required for Phase 06
    return {
      score: 450,
      probabilityOfDefault: 0.08,
      riskLevel: 'LOW',
      recommendation: 'APPROVE',
      modelVersion: 'dev-mock-v1',
    };
  }
}
