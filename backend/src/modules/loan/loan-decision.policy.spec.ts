import { evaluateLoanDecision } from './loan-decision.policy';

const policy = {
  autoApprovalEnabled: true,
  autoApprovalThreshold: 0.1,
  assistedReviewThreshold: 0.25,
  maxAutoApprovalAmount: 30_000_000,
  policyVersion: 'test-policy-v1',
};

describe('evaluateLoanDecision', () => {
  it('auto-approves only below the configured PD boundary', () => {
    expect(
      evaluateLoanDecision(
        { probabilityOfDefault: 0.0999, loanAmount: 20_000_000 },
        policy,
      ),
    ).toMatchObject({
      mode: 'AUTO',
      outcome: 'APPROVED',
      requiresHumanDecision: false,
    });

    expect(
      evaluateLoanDecision(
        { probabilityOfDefault: 0.1, loanAmount: 20_000_000 },
        policy,
      ),
    ).toMatchObject({
      mode: 'ASSISTED',
      outcome: 'PENDING',
      requiresHumanDecision: true,
    });
  });

  it('fails safe when AI output is missing or malformed', () => {
    expect(
      evaluateLoanDecision(
        { probabilityOfDefault: undefined, loanAmount: 20_000_000 },
        policy,
      ),
    ).toMatchObject({
      mode: 'MANUAL',
      outcome: 'PENDING',
      requiresHumanDecision: true,
    });
  });

  it('routes hard blockers to human review even with low PD', () => {
    expect(
      evaluateLoanDecision(
        {
          probabilityOfDefault: 0.01,
          loanAmount: 20_000_000,
          hardBlockers: ['EKYC_NOT_APPROVED'],
        },
        policy,
      ),
    ).toMatchObject({
      mode: 'MANUAL',
      outcome: 'PENDING',
      requiresHumanDecision: true,
    });
  });

  it('routes amount above the automatic limit to assisted review', () => {
    expect(
      evaluateLoanDecision(
        { probabilityOfDefault: 0.05, loanAmount: 40_000_000 },
        policy,
      ),
    ).toMatchObject({
      mode: 'ASSISTED',
      outcome: 'PENDING',
      requiresHumanDecision: true,
    });
  });
});
