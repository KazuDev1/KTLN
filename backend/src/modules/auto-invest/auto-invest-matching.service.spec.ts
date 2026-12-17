import { toDecimal128 } from '@common/utils/decimal.util';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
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
    totalBudget: toDecimal128(1_000_000),
  };

  function createSubject(
    claimed: unknown = config,
    availableBalance = 10_000_000,
  ) {
    const createdExecutionInputs: Record<string, unknown>[] = [];
    const loans = { findOne: jest.fn().mockReturnValue(execQuery(loan)) };
    const configs = {
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue(execQuery([config])),
      }),
      findOneAndUpdate: jest.fn().mockReturnValue(execQuery(claimed)),
      updateOne: jest.fn().mockReturnValue(execQuery({ modifiedCount: 1 })),
    };
    const executions = {
      create: jest.fn().mockImplementation((input: Record<string, unknown>) => {
        createdExecutionInputs.push(input);
        return Promise.resolve({
          id: `autoexec-${createdExecutionInputs.length}`,
        });
      }),
      findOne: jest.fn().mockReturnValue(execQuery(null)),
      updateOne: jest.fn().mockReturnValue(execQuery({ modifiedCount: 1 })),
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
    const banking = {
      listAccounts: jest.fn().mockResolvedValue({
        accounts: [
          {
            availableBalance,
            id: 'savings-1',
            isDefault: true,
            status: 'ACTIVE',
          },
        ],
      }),
    };
    return {
      banking,
      configs,
      createdExecutionInputs,
      executions,
      investmentModel,
      investments,
      loans,
      service: new AutoInvestMatchingService(
        configs as any,
        executions as any,
        loans as any,
        investmentModel as any,
        investments as any,
        banking as any,
      ),
    };
  }

  it('creates an investment authorized by the standing mandate', async () => {
    const { configs, investments, service } = createSubject();
    await service.matchLoan('loan-1');

    expect(configs.find().sort).toHaveBeenCalledWith({
      createdAt: 1,
      id: 1,
      lastMatchedAt: 1,
    });
    expect(configs.find).toHaveBeenCalledWith({ status: 'ACTIVE' });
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

  it('restores the reserved mandate budget when the investor balance is insufficient', async () => {
    const subject = createSubject();
    subject.investments.create.mockRejectedValueOnce(
      new AppException(ErrorCode.INSUFFICIENT_FUNDS),
    );

    await expect(subject.service.matchLoan('loan-1')).resolves.toEqual([]);

    expect(subject.configs.updateOne).toHaveBeenCalledWith(
      { id: 'autocfg-1' },
      {
        $inc: {
          reservedAmount: toDecimal128(-500_000),
        },
      },
    );
    expect(subject.executions.updateOne).toHaveBeenCalledWith(
      { id: 'autoexec-1' },
      {
        $set: {
          failureCode: 'INVESTMENT_FAILED',
          status: 'FAILED',
        },
      },
    );
  });

  it('uses the config criteria and links the version to the execution', async () => {
    const mandate = {
      ...config,
      configVersion: 2,
      currentConfigVersionId: 'autocfgv-2',
      perLoanAmount: toDecimal128(300_000),
    };
    const subject = createSubject(mandate);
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
      }),
    );
    expect(subject.createdExecutionInputs[0]?.criteriaSnapshot).toEqual({
      allocationMethod: 'FIXED_ORDER_ROUND_ROBIN',
      unitAmount: 100_000,
      unitCount: 3,
    });
  });

  it('counts manual and auto investments toward the per-loan exposure limit', async () => {
    const subject = createSubject();
    subject.investmentModel.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue(
          execQuery([
            {
              amount: toDecimal128(300_000),
              loanId: 'loan-1',
              principalReturned: toDecimal128(0),
            },
          ]),
        ),
      }),
    });

    await subject.service.matchLoan('loan-1');

    expect(subject.investmentModel.find).toHaveBeenCalledWith(
      expect.objectContaining({
        borrowerId: 'borrower-1',
        investorId: 'investor-1',
      }),
    );
    expect(subject.investments.create).toHaveBeenCalledWith(
      'investor-1',
      'loan-1',
      expect.objectContaining({ amount: 200_000 }),
    );
  });

  it('does not auto invest when manual exposure already exhausts the loan limit', async () => {
    const subject = createSubject();
    subject.investmentModel.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue(
          execQuery([
            {
              amount: toDecimal128(600_000),
              loanId: 'loan-1',
              principalReturned: toDecimal128(0),
            },
          ]),
        ),
      }),
    });

    await subject.service.matchLoan('loan-1');

    expect(subject.investments.create).not.toHaveBeenCalled();
  });

  it('subtracts returned principal when checking borrower exposure', async () => {
    const subject = createSubject();
    subject.investmentModel.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue(
          execQuery([
            {
              amount: toDecimal128(800_000),
              loanId: 'older-loan',
              principalReturned: toDecimal128(200_000),
            },
          ]),
        ),
      }),
    });

    await subject.service.matchLoan('loan-1');

    expect(subject.investments.create).toHaveBeenCalledWith(
      'investor-1',
      'loan-1',
      expect.objectContaining({ amount: 400_000 }),
    );
  });

  it('allows another execution after a previous execution completed', async () => {
    const subject = createSubject();
    subject.executions.findOne.mockReturnValue(execQuery(null));

    await subject.service.matchLoan('loan-1');

    expect(subject.executions.findOne).toHaveBeenCalledWith({
      configId: 'autocfg-1',
      loanId: 'loan-1',
      status: { $in: ['PROCESSING', 'RECONCILIATION_REQUIRED'] },
    });
    const createInput = subject.createdExecutionInputs[0];
    expect(String(createInput?.idempotencyKey)).toMatch(
      /^autoexec:autobatch:loan-1:[0-9a-f-]+:autocfg-1$/,
    );
  });

  it('uses fixed LRM order for repeated 100k rounds and batches per investor', async () => {
    const subject = createSubject();
    const secondConfig = {
      ...config,
      id: 'autocfg-2',
      investorId: 'investor-2',
      mandateCode: 'AUT-2',
    };
    subject.loans.findOne.mockReturnValue(
      execQuery({ ...loan, amount: toDecimal128(700_000) }),
    );
    subject.configs.find.mockReturnValue({
      sort: jest.fn().mockReturnValue(execQuery([config, secondConfig])),
    });

    await subject.service.matchLoan('loan-1');

    expect(subject.investments.create).toHaveBeenCalledTimes(2);
    expect(subject.investments.create).toHaveBeenNthCalledWith(
      1,
      'investor-1',
      'loan-1',
      expect.objectContaining({ amount: 400_000 }),
    );
    expect(subject.investments.create).toHaveBeenNthCalledWith(
      2,
      'investor-2',
      'loan-1',
      expect.objectContaining({ amount: 300_000 }),
    );
    expect(subject.executions.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        unitAmount: toDecimal128(100_000),
        unitCount: 4,
      }),
    );
    expect(subject.executions.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        unitAmount: toDecimal128(100_000),
        unitCount: 3,
      }),
    );
  });

  it('blocks a new execution while an earlier one needs resolution', async () => {
    const subject = createSubject();
    subject.executions.findOne.mockReturnValue(
      execQuery({ id: 'autoexec-processing', status: 'PROCESSING' }),
    );

    await subject.service.matchLoan('loan-1');

    expect(subject.configs.findOneAndUpdate).not.toHaveBeenCalled();
    expect(subject.investments.create).not.toHaveBeenCalled();
  });

  it('requires reconciliation instead of releasing budget after investment succeeds', async () => {
    const subject = createSubject();
    subject.configs.updateOne.mockReturnValue({
      exec: jest.fn().mockRejectedValue(new Error('counter update failed')),
    });

    await subject.service.matchLoan('loan-1');

    expect(subject.configs.updateOne).toHaveBeenCalledTimes(1);
    expect(subject.executions.updateOne).toHaveBeenLastCalledWith(
      { id: 'autoexec-1' },
      {
        $set: {
          failureCode: 'INVESTMENT_RECONCILIATION_REQUIRED',
          status: 'RECONCILIATION_REQUIRED',
        },
      },
    );
  });

  it('caps investment to floored wallet balance and skips investors with less than 100k', async () => {
    const capped = createSubject(config, 250_000);
    await capped.service.matchLoan('loan-1');
    expect(capped.investments.create).toHaveBeenCalledWith(
      'investor-1',
      'loan-1',
      expect.objectContaining({ amount: 200_000 }),
    );

    const empty = createSubject(config, 99_999);
    await empty.service.matchLoan('loan-1');
    expect(empty.investments.create).not.toHaveBeenCalled();
    expect(empty.executions.create).not.toHaveBeenCalled();
  });

  it('queries only non-expired funding loans with signed application contracts', async () => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    jest.useFakeTimers().setSystemTime(now);
    try {
      const subject = createSubject();
      subject.loans.findOne.mockReturnValue(execQuery(null));

      await subject.service.matchLoan('loan-unready');

      expect(subject.loans.findOne).toHaveBeenCalledWith({
        id: 'loan-unready',
        status: 'FUNDING',
        fundingStartedAt: { $ne: null },
        fundingExpiresAt: { $gt: now },
        currentApplicationContractId: { $ne: null },
      });
      expect(subject.investments.create).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
