export interface AiScoringResult {
  score: number;
  probabilityOfDefault: number;
  riskLevel: string;
  recommendation: string;
  modelVersion: string;
}

export const CREDIT_SCORING_PORT = 'CREDIT_SCORING_PORT';

export interface CreditScoringPort {
  scoreLoan(loanId: string, features: any): Promise<AiScoringResult>;
}
