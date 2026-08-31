import { ConfigService } from '@nestjs/config';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { HttpCreditScoringAdapter } from './http-credit-scoring.adapter';
import type { LoanRiskPredictionInput } from './credit-scoring.port';

describe('HttpCreditScoringAdapter', () => {
  const input: LoanRiskPredictionInput = {
    creditHistoryLengthYears: 4,
    priorDefaultOnFile: 'N',
    loanAmountVnd: 10_000_000,
    loanAnnualInterestRate: 18,
    loanIntent: 'EDUCATION',
    loanPercentIncome: 0.08,
    personAge: 36,
    personEmploymentLengthYears: 3,
    personHomeOwnership: 'RENT',
    personIncomeMonthlyVnd: 10_000_000,
  };

  const fetchMock = jest.fn();
  const originalFetch = global.fetch;

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  function adapter() {
    const config = {
      get: jest.fn((key: string) => {
        const values: Record<string, string | number> = {
          'integrations.creditScoringApiTimeoutMs': 1_000,
          'integrations.creditScoringApiUrl': 'http://credit-scoring.internal',
          'integrations.creditScoringInternalApiKey': 'internal-test-key',
        };
        return values[key];
      }),
    } as unknown as ConfigService;
    return new HttpCreditScoringAdapter(config);
  }

  it('maps the canonical backend request and validated Python response', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        credit_score: 650,
        default_probability: 0.084,
        loan_grade: 'C',
        model_version: 'xgboost-credit-risk-v1',
        predicted_status: 0,
        recommendation: 'Continue standard staff review.',
        risk_level: 'LOW',
      }),
    });

    await expect(adapter().scoreLoan('loan-public-1', input)).resolves.toEqual({
      modelVersion: 'xgboost-credit-risk-v1',
      predictedStatus: 0,
      probabilityOfDefault: 0.084,
      recommendation: 'Continue standard staff review.',
      riskLevel: 'LOW',
      score: 650,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://credit-scoring.internal/predict',
      expect.objectContaining({
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          'X-Internal-API-Key': 'internal-test-key',
          'X-Loan-Application-Id': 'loan-public-1',
        }),
        method: 'POST',
      }),
    );
    const request = fetchMock.mock.calls[0][1];
    expect(JSON.parse(request.body)).toEqual({
      cb_person_cred_hist_length: 4,
      cb_person_default_on_file: 'N',
      loan_amnt: 10_000_000,
      loan_int_rate: 18,
      loan_intent: 'EDUCATION',
      loan_percent_income: 0.08,
      person_age: 36,
      person_emp_length: 3,
      person_home_ownership: 'RENT',
      person_income: 10_000_000,
    });
  });

  it('maps malformed or non-success provider responses to a sanitized app error', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({ default_probability: 2 }),
    });

    await expect(
      adapter().scoreLoan('loan-public-1', input),
    ).rejects.toMatchObject({
      code: ErrorCode.AI_SCORING_UNAVAILABLE,
    } satisfies Partial<AppException>);
  });

  it('never falls back to a development result when the HTTP service is unavailable', async () => {
    fetchMock.mockRejectedValue(new Error('connect ECONNREFUSED'));

    await expect(
      adapter().scoreLoan('loan-public-1', input),
    ).rejects.toMatchObject({
      code: ErrorCode.AI_SCORING_UNAVAILABLE,
    } satisfies Partial<AppException>);
  });
});
