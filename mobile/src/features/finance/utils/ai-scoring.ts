import { modernBankingColors } from '@/theme/tokens';
type AiScoringSource = {
  aiRiskScore?: number | null;
  aiProbabilityOfDefault?: number | null;
  aiRiskLevel?: string | null;
  aiAssessment?: {
    score?: number | null;
    probabilityOfDefault?: number | null;
    riskLevel?: string | null;
    borrowerDescription?: string | null;
    status?: string | null;
    assessedAt?: string | null;
  } | null;
};

export type AiRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface AiScoringDetails {
  score: number | null;
  defaultProbability: number | null;
  riskLevel: AiRiskLevel | null;
  label: string;
  tone: string;
  status: string | null;
  borrowerDescription: string | null;
  assessedAt: string | null;
}

/**
 * Normalize model output returned with a loan.
 * Never infer a probability, grade, or risk level from another field.
 */
export function getAiScoringDetails(
  loan: AiScoringSource,
): AiScoringDetails {
  const assessment = loan.aiAssessment;
  const rawScore = assessment?.score ?? loan.aiRiskScore;
  const parsedScore = rawScore == null ? Number.NaN : Number(rawScore);
  const score = Number.isFinite(parsedScore) ? parsedScore : null;

  const rawProbability = assessment?.probabilityOfDefault ?? loan.aiProbabilityOfDefault;
  const parsedProbability = rawProbability == null
    ? Number.NaN
    : Number(rawProbability);
  const defaultProbability = Number.isFinite(parsedProbability)
    && parsedProbability >= 0
    && parsedProbability <= 1
    ? parsedProbability
    : null;

  const normalizedRiskLevel = String(assessment?.riskLevel ?? loan.aiRiskLevel ?? '').toUpperCase();
  const riskLevel: AiRiskLevel | null = normalizedRiskLevel === 'LOW'
    || normalizedRiskLevel === 'MEDIUM'
    || normalizedRiskLevel === 'HIGH'
    ? normalizedRiskLevel
    : null;
  const status = assessment?.status ?? null;
  const borrowerDescription = assessment?.borrowerDescription ?? null;
  const assessedAt = assessment?.assessedAt ?? null;

  switch (riskLevel) {
    case 'LOW':
      return { score, defaultProbability, riskLevel, label: 'Rủi ro thấp', tone: modernBankingColors.success, status, borrowerDescription, assessedAt };
    case 'MEDIUM':
      return { score, defaultProbability, riskLevel, label: 'Rủi ro vừa', tone: modernBankingColors.warning, status, borrowerDescription, assessedAt };
    case 'HIGH':
      return { score, defaultProbability, riskLevel, label: 'Rủi ro cao', tone: modernBankingColors.error, status, borrowerDescription, assessedAt };
    default:
      return {
        score,
        defaultProbability,
        riskLevel: null,
        label: status === 'RUNNING' || status === 'PROCESSING'
          ? 'Đang đánh giá tín dụng...'
          : status === 'RETRY_REQUIRED' || status === 'FAILED'
            ? 'Không thể đánh giá tự động'
            : 'Chưa có dữ liệu AI',
        tone: modernBankingColors.textSecondary,
        status,
        borrowerDescription,
        assessedAt,
      };
  }
}
