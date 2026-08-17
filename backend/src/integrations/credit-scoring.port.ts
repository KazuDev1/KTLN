/**
 * Decision-support contract for one submitted loan application.
 *
 * This is intentionally separate from BorrowerProfile.creditScore. The score
 * returned by the Python model is an optional technical audit value, while the
 * persisted probability/risk/recommendation belong to the Loan only.
 */
export interface LoanRiskPredictionInput {
  personAge: number;
  personIncomeMonthlyVnd: number;
  personHomeOwnership: 'OWN' | 'MORTGAGE' | 'RENT' | 'OTHER';
  personEmploymentLengthYears: number;
  loanIntent:
    | 'PERSONAL'
    | 'EDUCATION'
    | 'MEDICAL'
    | 'VENTURE'
    | 'HOMEIMPROVEMENT'
    | 'DEBTCONSOLIDATION';
  loanAmountVnd: number;
  loanAnnualInterestRate: number | null;
  loanPercentIncome: number;
  /** KLTN policy: always `N`; not a borrower-supplied or verified bureau value. */
  priorDefaultOnFile: 'N';
  creditHistoryLengthYears: number;
}

export interface AiScoringResult {
  /** Technical, model-derived value. Never a borrower P2P credit score. */
  score: number;
  probabilityOfDefault: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  recommendation: string;
  modelVersion: string;
  predictedStatus: 0 | 1;
}

export const CREDIT_SCORING_PORT = 'CREDIT_SCORING_PORT';

export interface CreditScoringPort {
  scoreLoan(
    loanId: string,
    input: LoanRiskPredictionInput,
  ): Promise<AiScoringResult>;
}
