import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import {
  AiScoringResult,
  CreditScoringPort,
  LoanRiskPredictionInput,
} from './credit-scoring.port';

type PredictionPayload = Record<string, unknown>;

@Injectable()
export class HttpCreditScoringAdapter implements CreditScoringPort {
  private readonly logger = new Logger(HttpCreditScoringAdapter.name);

  constructor(private readonly config: ConfigService) {}

  async scoreLoan(
    loanId: string,
    input: LoanRiskPredictionInput,
  ): Promise<AiScoringResult> {
    const baseUrl = this.config
      .get<string>('integrations.creditScoringApiUrl')
      ?.replace(/\/$/, '');
    const timeoutMs =
      this.config.get<number>('integrations.creditScoringApiTimeoutMs') ??
      5_000;
    const internalApiKey = this.config.get<string>(
      'integrations.creditScoringInternalApiKey',
    );

    if (!baseUrl) {
      this.logger.error(
        'Credit scoring HTTP adapter has no API URL configuration',
      );
      throw new AppException(ErrorCode.AI_SCORING_UNAVAILABLE, {
        details: { failureCategory: 'AI_UNAVAILABLE' },
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const endpoint = `${baseUrl}/predict`;
      this.logger.log(`[AI] provider=HTTP loan=${loanId} endpoint=${endpoint}`);
      const response = await fetch(endpoint, {
        body: JSON.stringify({
          person_age: input.personAge,
          person_income: input.personIncomeMonthlyVnd,
          person_home_ownership: input.personHomeOwnership,
          person_emp_length: input.personEmploymentLengthYears,
          loan_intent: input.loanIntent,
          loan_amnt: input.loanAmountVnd,
          loan_int_rate: input.loanAnnualInterestRate,
          loan_percent_income: input.loanPercentIncome,
          cb_person_default_on_file: input.priorDefaultOnFile,
          cb_person_cred_hist_length: input.creditHistoryLengthYears,
        }),
        headers: {
          'Content-Type': 'application/json',
          ...(internalApiKey ? { 'X-Internal-API-Key': internalApiKey } : {}),
          'X-Loan-Application-Id': loanId,
        },
        method: 'POST',
        signal: controller.signal,
      });
      const payload = await this.readPayload(response);
      if (!response.ok) {
        this.logger.warn(
          `Credit scoring service rejected loan ${loanId} (HTTP ${response.status})`,
        );
        throw new AppException(ErrorCode.AI_SCORING_UNAVAILABLE, {
          details: {
            failureCategory:
              response.status >= 500 ? 'AI_UNAVAILABLE' : 'PERMANENT_ERROR',
          },
        });
      }
      const result = this.toResult(payload);
      this.logger.log(
        `[AI] model=${result.modelVersion} scoring completed for loan ${loanId}`,
      );
      return result;
    } catch (error) {
      if (error instanceof AppException) throw error;
      this.logger.warn(
        `Credit scoring service is unavailable for loan ${loanId}: ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
      throw new AppException(ErrorCode.AI_SCORING_UNAVAILABLE, {
        cause: error,
        details: { failureCategory: 'TEMPORARY_ERROR' },
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  private async readPayload(response: Response): Promise<PredictionPayload> {
    try {
      const value: unknown = await response.json();
      return this.isRecord(value) ? value : {};
    } catch {
      return {};
    }
  }

  private toResult(payload: PredictionPayload): AiScoringResult {
    const score = this.number(payload.credit_score, 300, 850);
    const probabilityOfDefault = this.number(payload.default_probability, 0, 1);
    const riskLevel = payload.risk_level;
    const recommendation = payload.recommendation;
    const modelVersion = payload.model_version;
    const predictedStatus = payload.predicted_status;

    if (
      score === null ||
      probabilityOfDefault === null ||
      !['LOW', 'MEDIUM', 'HIGH'].includes(String(riskLevel)) ||
      typeof recommendation !== 'string' ||
      recommendation.trim().length === 0 ||
      typeof modelVersion !== 'string' ||
      modelVersion.trim().length === 0 ||
      (predictedStatus !== 0 && predictedStatus !== 1)
    ) {
      this.logger.error(
        'Credit scoring service returned an invalid prediction payload',
      );
      throw new AppException(ErrorCode.AI_SCORING_UNAVAILABLE, {
        details: { failureCategory: 'PERMANENT_ERROR' },
      });
    }

    return {
      score,
      probabilityOfDefault,
      riskLevel: riskLevel as AiScoringResult['riskLevel'],
      recommendation,
      modelVersion,
      predictedStatus,
    };
  }

  private number(
    value: unknown,
    minimum: number,
    maximum: number,
  ): number | null {
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) && parsed >= minimum && parsed <= maximum
      ? parsed
      : null;
  }

  private isRecord(value: unknown): value is PredictionPayload {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
