import { toDecimal128 } from '@common/utils/decimal.util';
import { AutoInvestMatchingService } from './auto-invest-matching.service';

function execQuery<T>(value: T) {
  return { exec: jest.fn().mockResolvedValue(value) };
}

describe('AutoInvestMatchingService', () => {
  const loan = {
    aiRiskLevel: 'LOW',
    amount: toDecimal128(5_000_000),
    annualInterestRate: toDecimal128(12),
    borrowerId: 'borrower-1',
    fundedAmount: toDecimal128(0),
    id: 'loan-1',
    loanProductId: 1,
    reservedFundingAmount: toDecimal128(0),
    status: 'FUNDING',
    termMonths: 6,
  };
  const config = {
    activePrincipal: toDecimal128(0),
    configVersion: 1,
    eligibleAmount: toDecimal128(1_000_000),
    id: 'autocfg-1',
    investorId: 'investor-1',
    loanProductIds: [1],
    mandateCode: 'AUT-1',
    maxInterestRate: toDecimal128(18),
    minInterestRate: toDecimal128(10),
    perBorrowerLimit: toDecimal128(1_000_000),
    perLoanAmount: toDecimal128(500_000),
    reservedAmount: toDecimal128(0),
    riskLevels: ['LOW'],
    sourceSavingsAccountId: 'savings-1',
    status: 'ACTIVE',
    termRanges: [{ minMonths: 4, maxMonths: 6 }],
    totalBudget: toDecimal128(10_000_000),
  };

  function createSubject(
    claimed: unknown = config,
    currentVersion: unknown = null,
  ) {
    const loans = { findOne: jest.fn().mockReturnValue(execQuery(loan)) };
    const configs = {
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue(execQuery([config])),
      }),
      findOneAndUpdate: jest.fn().mockReturnValue(execQuery(claimed)),
      updateOne: jest.fn().mockReturnValue(execQuery({ modifiedCount: 1 })),
    };
    const executions = {
      create: jest.fn().mockResolvedValue({ id: 'autoexec-1' }),
      findOne: jest.fn().mockReturnValue(execQuery(null)),
      updateOne: jest.fn().mockReturnValue(execQuery({ modifiedCount: 1 })),
    };
    const configVersions = {
      findOne: jest.fn().mockReturnValue(execQuery(currentVersion)),
    };
    const investmentModel = {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue(execQuery([])),
        }),
      }),
    };
    const investments = {
      create: jest.fn().mockResolvedValue({ id: 'inv-1' }),
    };
    return {
      configs,
      executions,
      investments,
      service: new AutoInvestMatchingService(
        configs as any,
        configVersions as any,
        executions as any,
        loans as any,
        investmentModel as any,
        investments as any,
      ),
    };
  }

  it('creates an investment authorized by the standing mandate', async () => {
    const { investments, service } = createSubject();
    await service.matchLoan('loan-1');

    expect(investments.create).toHaveBeenCalledWith(
      'investor-1',
      'loan-1',
      expect.objectContaining({
        amount: 500_000,
        authorizationMethod: 'AUTO_INVEST_MANDATE',
        autoInvestConfigId: 'autocfg-1',
        origin: 'AUTO_INVEST',
      }),
    );
  });

  it('does not invest when another worker already changed the config counters', async () => {
    const { investments, service } = createSubject(null);
    await service.matchLoan('loan-1');
    expect(investments.create).not.toHaveBeenCalled();
  });

  it('uses the immutable current version and links it to the execution', async () => {
    const mandate = { ...config, currentConfigVersionId: 'autocfgv-2' };
    const version = {
      ...config,
      id: 'autocfgv-2',
      mandateId: config.id,
      perLoanAmount: toDecimal128(300_000),
      version: 2,
    };
    const subject = createSubject(mandate, version);
    subject.configs.find.mockReturnValue({
      sort: jest.fn().mockReturnValue(execQuery([mandate])),
    });

    await subject.service.matchLoan('loan-1');

    expect(subject.investments.create).toHaveBeenCalledWith(
      'investor-1',
      'loan-1',
      expect.objectContaining({ amount: 300_000 }),
    );
    expect(subject.executions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        configVersion: 2,
        configVersionId: 'autocfgv-2',
        criteriaSnapshot: null,
      }),
    );
  });
});
