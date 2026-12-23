import { toDecimal128 } from '@common/utils/decimal.util';
import { LoanDisbursementGuardsService } from './loan-disbursement-guards.service';
import { LoanDisbursementPolicyService } from './loan-disbursement-policy.service';

function query(value: unknown) {
  return {
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(value),
  };
}

function funded() {
  const now = new Date();
  const loan = {
    id: 'loan',
    borrowerId: 'borrower',
    amount: toDecimal128(1_000_000),
    fundedAmount: toDecimal128(1_000_000),
    status: 'FUNDED',
    fundedAt: now,
    contractFlowVersion: 2,
    signingStatus: 'SIGNED',
    receivingAccountId: 'receiver',
  };
  const positions = [300_000, 200_000, 500_000].map((amount, index) => ({
    id: 'position-' + index,
    amount: toDecimal128(amount),
    investorId: index < 2 ? 'alice' : 'bob',
    fundingState: 'CONFIRMED',
    fundingPath: 'CUSTODY',
    fundingAuthorizedAt: now,
  }));
  const movements = positions.map((item) => ({
    investmentId: item.id,
    amount: item.amount,
    fromUserId: item.investorId,
  }));
  const contract = {
    flowVersion: 2,
    scope: 'FUNDED',
    status: 'ACTIVE',
    finalizedAt: now,
    signingStatus: 'SIGNED',
    borrowerAcceptance: { signatureId: 'sig-borrower' },
    signers: ['borrower', 'alice', 'bob'].map((userId) => ({
      id: 'sig-' + userId,
      userId,
      status: 'SIGNED',
      signedAt: now,
      role: userId === 'borrower' ? 'BORROWER' : 'INVESTOR',
      amount: userId === 'borrower' ? 1_000_000 : 500_000,
      investmentIds: positions
        .filter((item) => item.investorId === userId)
        .map((item) => item.id),
    })),
    investorAcceptancesSnapshot: positions.map((item) => ({
      acceptanceId: 'sig-' + item.investorId,
      investmentId: item.id,
      investorId: item.investorId,
      amount: Number(item.amount.toString()),
    })),
  };
  const guards = new LoanDisbursementGuardsService(
    { findOne: () => query(contract) } as any,
    { find: () => query(positions) } as any,
    {
      getSettlementSavingsAccountId: () => 'settlement',
      getSavingsAccount: async (id: string) => ({
        id,
        active: true,
        currencyCode: 'VND',
        availableBalance: 1_000_000,
      }),
      findClient: async () => ({ id: 'customer' }),
      verifySavingsAccountOwnership: async () => true,
    } as any,
    { find: () => query(movements) } as any,
    undefined,
    {} as any,
  );
  return { loan, guards, contract, positions, movements };
}

describe('signed V2 disbursement', () => {
  it('accepts one signature for multiple positions only if every transfer and signer matches', async () => {
    const { loan, guards } = funded();
    await expect(
      guards.assertDisbursementReady(loan as any),
    ).resolves.toMatchObject({ ready: true, custodyAmount: 1_000_000 });
  });

  const invalidCases: Record<
    string,
    (input: ReturnType<typeof funded>) => void
  > = {
    'pending loan': ({ loan }) => {
      loan.signingStatus = 'PENDING';
    },
    'expired agreement': ({ contract }) => {
      contract.signingStatus = 'EXPIRED';
    },
    'pending borrower': ({ contract }) => {
      contract.signers[0].status = 'PENDING';
    },
    'pending lender': ({ contract }) => {
      contract.signers[1].status = 'SIGNING';
    },
    'missing lender': ({ contract }) => {
      contract.signers.pop();
    },
    'wrong lender': ({ contract }) => {
      contract.signers[1].userId = 'carol';
    },
    'wrong signer amount': ({ contract }) => {
      contract.signers[1].amount++;
    },
    'duplicate investment': ({ contract }) => {
      contract.signers[1].investmentIds[1] = 'position-0';
    },
    'changed membership': ({ contract }) => {
      contract.investorAcceptancesSnapshot[0].acceptanceId = 'sig-bob';
    },
    'different funding owner': ({ movements }) => {
      movements[0].fromUserId = 'mallory';
    },
    'incomplete funding': ({ positions }) => {
      positions[0].fundingState = 'PENDING';
    },
    'legacy direct payout': ({ positions }) => {
      positions[0].fundingPath = 'DIRECT_SINGLE_INVESTOR';
    },
  };
  it.each(Object.entries(invalidCases))('blocks %s', async (_, mutate) => {
    const state = funded();
    mutate(state);
    await expect(
      state.guards.assertDisbursementReady(state.loan as any),
    ).rejects.toMatchObject({ code: 'LOAN_NOT_READY_FOR_DISBURSEMENT' });
  });

  it('allows only one automatic disbursement when two finalization callbacks arrive', async () => {
    const { loan, guards } = funded();
    const executor = {
      executeDisbursement: jest.fn().mockResolvedValue({ status: 'ACTIVE' }),
    };
    // Model the loan compare-and-set; the second invocation no longer matches.
    const claim = jest
      .fn()
      .mockReturnValueOnce(query({ ...loan, disbursementStatus: 'PENDING' }))
      .mockReturnValueOnce(query(null));
    const policy = new LoanDisbursementPolicyService(
      executor as any,
      { findLoanForCoreOperation: async () => loan } as any,
      guards,
      { findOneAndUpdate: claim } as any,
      { create: jest.fn() } as any,
    );
    await Promise.all([
      policy.orchestrateFundedLoan(loan.id),
      policy.orchestrateFundedLoan(loan.id),
    ]);
    expect(claim).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'FUNDED',
        signingStatus: 'SIGNED',
        refundBatchId: null,
        $or: expect.arrayContaining([{ disbursementStatus: null }]),
      }),
      expect.anything(),
      expect.anything(),
    );
    expect(executor.executeDisbursement).toHaveBeenCalledTimes(1);
  });
});
