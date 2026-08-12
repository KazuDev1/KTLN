import { Injectable, NotImplementedException } from '@nestjs/common';
import { AiScoringResult, CreditScoringPort } from './credit-scoring.port';

@Injectable()
export class HttpCreditScoringAdapter implements CreditScoringPort {
  async scoreLoan(loanId: string, features: any): Promise<AiScoringResult> {
    // This adapter should connect to the actual FastAPI AI service once it's available.
    // For now, it throws NotImplementedException to ensure a strict boundary.
    // It should never fall back to a silent mock in production.
    throw new NotImplementedException(
      'HttpCreditScoringAdapter is not implemented yet.',
    );
  }
}
