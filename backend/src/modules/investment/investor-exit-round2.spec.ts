import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { createTestService } from '@common/service-test.fixture';
import { toDecimal128 as d } from '@common/utils/decimal.util';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import {
  memoryModel,
  setup as payoffSetup,
} from '@modules/payment/financial-test.fixture';
import { InvestorRepaymentAllocationService } from '@modules/payment/investor-repayment-allocation.service';
import { StaffCustomerDirectoryQueryDto } from '@modules/staff/dto/staff-customer-directory.dto';
import { StaffCustomerDirectoryService } from '@modules/staff/staff-customer-directory.service';
import 'reflect-metadata';
import { outstandingOwnershipCents } from './investment-ownership';
import { INVESTMENT_READ_PROVIDERS } from './investment-read.providers';
import {
  PRIMARY_COMMITTED_FILTER,
  PRIMARY_VOLUME_CONDITION,
} from './investment-source';
import { InvestmentService } from './investment.service';
import { InvestorExitService } from './investor-exit.service';

const consent = () => ({
  acceptedAt: new Date(),
  termsVersion: 'INVESTOR_TRANSFER_MVP_V1' as const,
  termsHash: 'terms',
  securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP' as const,
  verificationReference: 'verification',
  accruedInterestWaiverAccepted: true,
});

async function setup() {
  const investments = memoryModel(),
    requests = memoryModel(),
    transfers = memoryModel();
  const loans = memoryModel(),
    users = memoryModel(),
    payments = memoryModel(),
    movements = memoryModel(),
    configs = memoryModel();
  const loan = await loans.create({
    id: 'L',
    borrowerId: 'borrower',
    status: 'ACTIVE',
    repaymentStatus: 'CURRENT',
    overdueDays: 0,
    outstandingPrincipal: d(22_000_000),
    amount: d(100_000_000),
    fundedAmount: d(100_000_000),
    currency: 'VND',
    annualInterestRate: d(12),
    termMonths: 12,
    actualDisbursementDate: new Date('2026-01-01'),
    referenceCode: 'LN-1',
  });
  const seller = await investments.create({
    id: 'A',
    investorId: 'A',
    borrowerId: 'borrower',
    loanId: 'L',
    sourceSavingsAccountId: 'A',
    fundingPath: 'CUSTODY',
    status: 'ACTIVE',
    amount: d(40_000_000),
    principalReturned: d(18_000_000),
    interestReceived: d(0),
    transferredPrincipal: d(0),
    refundedAmount: d(0),
    totalReceived: d(18_000_000),
  });
  await users.create({
    id: 'B',
    enabled: true,
    status: 'ACTIVE',
    ekycStatus: 'APPROVED',
    primaryRole: 'INVESTOR',
  });
  const balances: Record<string, number> = { A: 0, B: 30_000_000, custody: 0 };
  const inactive = new Set<string>();
  const providerTransfers: any[] = [];
  let failPayout = false;
  const fineract: any = {
    getSettlementSavingsAccountId: () => 'custody',
    getSavingsAccount: async (id: string) => ({
      id,
      clientId: id,
      currencyCode: 'VND',
      active: !inactive.has(id),
      availableBalance: balances[id] ?? 0,
    }),
    findSavingsTransfer: async (input: any) =>
      providerTransfers.find(
        (tx) => tx.externalReference === input.externalReference,
      ) ?? null,
    transferSavingsFunds: async (input: any) => {
      if (input.toSavingsAccountId === 'A' && failPayout) {
        failPayout = false;
        throw new Error('provider unavailable');
      }
      // Provider debit is authoritative and atomic; pre-read balance is not a reservation.
      if ((balances[input.fromSavingsAccountId] ?? 0) < input.amount)
        throw new AppException(ErrorCode.INSUFFICIENT_FUNDS);
      if (inactive.has(input.toSavingsAccountId))
        throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE);
      balances[input.fromSavingsAccountId] -= input.amount;
      balances[input.toSavingsAccountId] += input.amount;
      const tx = {
        ...input,
        transactionId: `tx-${providerTransfers.length + 1}`,
      };
      providerTransfers.push(tx);
      return tx;
    },
  };
  const banking: any = {
    getDefaultBankAccount: async (id: string) => ({
      id,
      status: inactive.has(id) ? 'INACTIVE' : 'ACTIVE',
    }),
    listAccounts: async (id: string) => ({
      accounts: [{ id, status: inactive.has(id) ? 'INACTIVE' : 'ACTIVE' }],
    }),
  };
  const financial = new FinancialMovementService(movements, fineract);
  const subject = new InvestorExitService(
    investments,
    requests,
    transfers,
    loans,
    users,
    payments,
    movements,
    banking,
    fineract,
    financial,
    configs,
  );
  const allocator = new InvestorRepaymentAllocationService(
    payments,
    investments,
    loans,
    banking,
    fineract,
    financial,
    { runInTransaction: async (fn: any) => fn(null) } as any,
    configs,
  );
  const list = () => subject.createRequest('A', 'A', consent());
  const buy = (id: string) => subject.accept('B', id, consent());
  const resume = (id: string) => {
    jest.setSystemTime(new Date(Date.now() + 180_000));
    return buy(id);
  };
  return {
    subject,
    allocator,
    list,
    buy,
    resume,
    investments,
    requests,
    transfers,
    loans,
    payments,
    movements,
    configs,
    users,
    fineract,
    balances,
    inactive,
    providerTransfers,
    loan,
    seller,
    failPayout: () => {
      failPayout = true;
    },
  };
}

describe('Investor Exit Round 2 actual orchestration with persistence/provider fixtures', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-02T00:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());

  it.each([
    'FAILED',
    'PARTIAL',
    'PENDING',
    'PROCESSING',
    'RECONCILIATION_REQUIRED',
  ])('blocks unresolved historical allocation %s', async (status) => {
    const s = await setup();
    const old = await s.payments.create({
      id: 'old',
      loanId: 'L',
      type: 'REPAYMENT',
      status: 'COMPLETED',
      allocationStatus: status,
    });
    await expect(s.list()).rejects.toMatchObject({
      code: ErrorCode.INVESTMENT_EXIT_BLOCKED_BY_PENDING_PAYOUT,
    });
    expect(s.providerTransfers).toHaveLength(0);
    old.allocationStatus = 'COMPLETED';
    await expect(s.list()).resolves.toMatchObject({
      eligiblePrincipal: 22_000_000,
    });
  });

  it('blocks an unresolved investor-return row even when parent allocation says completed', async () => {
    const s = await setup();
    await s.payments.create({
      loanId: 'L',
      investmentId: 'A',
      userId: 'A',
      type: 'INVESTOR_RETURN',
      status: 'FAILED',
    });
    await expect(s.list()).rejects.toMatchObject({
      code: ErrorCode.INVESTMENT_EXIT_BLOCKED_BY_PENDING_PAYOUT,
    });
  });

  it('blocks exit after real historical interest payout failure and allows exit after actual retry', async () => {
    const s = await setup();
    s.balances.custody = 500_000;
    const repayment = await s.payments.create({
      id: 'historical-interest',
      loanId: 'L',
      status: 'COMPLETED',
      type: 'REPAYMENT',
      allocationStatus: 'PENDING',
      principalAmount: d(0),
      interestAmount: d(500_000),
      fineractRepaymentTransactionId: 'historical-R',
    });
    s.failPayout();
    await s.allocator.allocateForRepayment(repayment);
    expect(repayment.allocationStatus).toBe('FAILED');
    expect(s.seller.principalReturned.toString()).toBe('18000000.00');
    await expect(s.list()).rejects.toMatchObject({
      code: ErrorCode.INVESTMENT_EXIT_BLOCKED_BY_PENDING_PAYOUT,
    });
    await s.allocator.reconcileRepayment(repayment.id);
    expect(repayment.allocationStatus).toBe('COMPLETED');
    expect(s.balances.A).toBe(500_000);
    await expect(s.list()).resolves.toMatchObject({
      eligiblePrincipal: 22_000_000,
    });
  });

  it('requires explicit waiver and exposes the actual interest rule', async () => {
    const s = await setup();
    expect(await s.subject.preview('A', 'A')).toMatchObject({
      accruedInterestHandling: 'WAIVED_TO_BUYER',
      transferPrice: 22_000_000,
    });
    await expect(
      s.subject.createRequest('A', 'A', {
        ...consent(),
        accruedInterestWaiverAccepted: false,
      }),
    ).rejects.toThrow('Explicit accrued interest waiver');
    const request = await s.list();
    await s.buy(request.id);
    expect(s.transfers.rows[0].agreementSnapshot).toMatchObject({
      accruedInterestHandling: 'WAIVED_TO_BUYER',
      sellerWaiverAccepted: true,
      sellerAccruedInterestCompensation: 0,
      interestRule:
        'UNPAID_UNALLOCATED_INTEREST_INCLUDING_PRE_TRANSFER_ACCRUAL_PASSES_TO_BUYER',
    });
  });

  it.each(['OVERDUE', 'DEFAULTED'])(
    'resumes durable money movement after %s without another debit',
    async (status) => {
      const s = await setup();
      const r = await s.list();
      s.failPayout();
      await expect(s.buy(r.id)).rejects.toThrow();
      expect(s.balances.B).toBe(8_000_000);
      expect(s.balances.custody).toBe(22_000_000);
      s.loan.status = status === 'DEFAULTED' ? 'OVERDUE' : status;
      if (status === 'DEFAULTED') {
        s.loan.repaymentStatus = 'DEFAULTED';
        s.loan.defaultedAt = new Date();
      }
      await s.resume(r.id);
      expect(s.transfers.rows).toHaveLength(1);
      expect(s.providerTransfers).toHaveLength(2);
      expect(s.balances).toEqual({ A: 22_000_000, B: 8_000_000, custody: 0 });
      expect(s.seller.status).toBe('TRANSFERRED');
      expect(s.requests.rows[0].status).toBe('COMPLETED');
    },
  );

  it('keeps an inactive seller destination pending and resumes the same destination after recovery', async () => {
    const s = await setup();
    const r = await s.list();
    s.failPayout();
    await expect(s.buy(r.id)).rejects.toThrow();
    s.inactive.add('A');
    await expect(s.resume(r.id)).rejects.toMatchObject({
      code: ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE,
    });
    expect(s.requests.rows[0].status).toBe('TRANSFER_PENDING');
    expect(s.loan.repaymentOperationKey).toBeTruthy();
    expect(s.transfers.rows[0].failureCode).toBe(
      ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE,
    );
    expect(s.balances.custody).toBe(22_000_000);
    expect(s.seller.status).toBe('ACTIVE');
    s.inactive.delete('A');
    await s.resume(r.id);
    expect(s.providerTransfers).toHaveLength(2);
  });

  it('recovers an ambiguous buyer debit response on an overdue loan using provider evidence', async () => {
    const s = await setup();
    const r = await s.list();
    const execute = s.fineract.transferSavingsFunds;
    let loseResponse = true;
    s.fineract.transferSavingsFunds = async (input: any) => {
      const result = await execute(input);
      if (input.fromSavingsAccountId === 'B' && loseResponse) {
        loseResponse = false;
        throw new Error('lost debit response');
      }
      return result;
    };
    await expect(s.buy(r.id)).rejects.toThrow();
    expect(s.balances.B).toBe(8_000_000);
    expect(s.movements.rows[0].status).toBe('FAILED');
    s.loan.status = 'OVERDUE';
    await s.resume(r.id);
    expect(s.providerTransfers).toHaveLength(2);
    expect(s.balances.custody).toBe(0);
    expect(s.seller.status).toBe('TRANSFERRED');
  });

  it('releases seller Auto Invest exposure and capacity exactly once', async () => {
    const s = await setup();
    s.seller.autoInvestConfigId = 'CFG';
    const config = await s.configs.create({
      id: 'CFG',
      investorId: 'A',
      activePrincipal: d(50_000_000),
      eligibleAmount: d(0),
      reservedAmount: d(0),
      totalBudget: d(50_000_000),
      autoReinvest: true,
    });
    const r = await s.list();
    await s.buy(r.id);
    await s.buy(r.id);
    expect(config.activePrincipal.toString()).toBe('28000000.00');
    expect(config.eligibleAmount.toString()).toBe('22000000.00');
    expect(config.transferExposureAppliedKeys).toHaveLength(1);
    expect(
      s.investments.rows.find((p: any) => p.investorId === 'B')
        .autoInvestConfigId,
    ).toBeNull();
  });

  it('does not subtract Auto Invest exposure twice when completion crashes after adjustment', async () => {
    const s = await setup();
    s.seller.autoInvestConfigId = 'CFG';
    const config = await s.configs.create({
      id: 'CFG',
      investorId: 'A',
      activePrincipal: d(50_000_000),
      eligibleAmount: d(0),
      reservedAmount: d(0),
      totalBudget: d(50_000_000),
      autoReinvest: true,
    });
    const r = await s.list();
    const original = s.requests.findOneAndUpdate;
    let fail = true;
    s.requests.findOneAndUpdate = (filter: any, update: any, options: any) => {
      if (update.$set?.status === 'COMPLETED' && fail)
        return {
          exec: async () => {
            fail = false;
            throw new Error('crash');
          },
        };
      return original(filter, update, options);
    };
    await expect(s.buy(r.id)).rejects.toThrow('crash');
    expect(config.activePrincipal.toString()).toBe('28000000.00');
    await s.resume(r.id);
    expect(config.activePrincipal.toString()).toBe('28000000.00');
    expect(config.transferExposureAppliedKeys).toHaveLength(1);
  });

  it('rejects a conflicting buyer-position record during ownership recovery', async () => {
    const s = await setup();
    const r = await s.list();
    await s.investments.create({
      transferOriginId: r.id,
      investorId: 'intruder',
      loanId: 'L',
      amount: d(22_000_000),
    });
    await expect(s.buy(r.id)).rejects.toMatchObject({
      code: ErrorCode.INVESTMENT_EXIT_CONFLICT,
    });
    expect(s.seller.status).toBe('ACTIVE');
    expect(s.loan.repaymentOperationKey).toBeTruthy();
  });

  it.each(['beforeSellerClose', 'afterSellerClose', 'afterAgreement'])(
    'recovers crash %s with stable ownership and agreement time',
    async (stage) => {
      const s = await setup();
      const r = await s.list();
      let fail = true;
      if (stage === 'beforeSellerClose' || stage === 'afterSellerClose') {
        const original = s.investments.updateOne;
        s.investments.updateOne = (filter: any, update: any) => {
          if (update.$inc?.transferredPrincipal && fail) {
            return {
              exec: async () => {
                if (stage === 'afterSellerClose')
                  await original(filter, update).exec();
                fail = false;
                throw new Error('crash');
              },
            };
          }
          return original(filter, update);
        };
      } else {
        const original = s.requests.findOneAndUpdate;
        s.requests.findOneAndUpdate = (
          filter: any,
          update: any,
          options: any,
        ) => {
          if (update.$set?.status === 'COMPLETED' && fail)
            return {
              exec: async () => {
                fail = false;
                throw new Error('crash');
              },
            };
          return original(filter, update, options);
        };
      }
      await expect(s.buy(r.id)).rejects.toThrow('crash');
      const t1 = s.transfers.rows[0].effectiveAt.toISOString();
      const agreementHash =
        s.transfers.rows[0].agreementSnapshot?.agreementHash;
      expect(s.loan.repaymentOperationKey).toBeTruthy();
      const repayment = await s.payments.create({
        id: 'newRepayment',
        loanId: 'L',
        status: 'COMPLETED',
        type: 'REPAYMENT',
        allocationStatus: 'PENDING',
        principalAmount: d(0),
        interestAmount: d(1),
        fineractRepaymentTransactionId: 'new',
      });
      await expect(
        s.allocator.allocateForRepayment(repayment),
      ).rejects.toMatchObject({ code: ErrorCode.REPAYMENT_IN_PROGRESS });
      await s.resume(r.id);
      expect(
        s.investments.rows.filter((p: any) => p.transferOriginId === r.id),
      ).toHaveLength(1);
      expect(outstandingOwnershipCents(s.seller)).toBe(0n);
      const buyer = s.investments.rows.find((p: any) => p.investorId === 'B');
      expect(outstandingOwnershipCents(buyer)).toBe(2_200_000_000n);
      expect(buyer.ownershipEffectiveAt.toISOString()).toBe(t1);
      expect(s.seller.ownershipEffectiveAt.toISOString()).toBe(t1);
      expect(s.transfers.rows[0].effectiveAt.toISOString()).toBe(t1);
      expect(s.transfers.rows[0].agreementSnapshot.effectiveAt).toBe(t1);
      if (agreementHash)
        expect(s.transfers.rows[0].agreementSnapshot.agreementHash).toBe(
          agreementHash,
        );
      expect(s.providerTransfers).toHaveLength(2);
    },
  );

  it('pays fresh principal and interest only to Buyer through the real movement/accounting path', async () => {
    const s = await setup();
    const r = await s.list();
    await s.buy(r.id);
    s.balances.custody = 5_500_000;
    const repayment = await s.payments.create({
      id: 'P',
      loanId: 'L',
      status: 'COMPLETED',
      type: 'REPAYMENT',
      allocationStatus: 'PENDING',
      principalAmount: d(5_000_000),
      interestAmount: d(500_000),
      fineractRepaymentTransactionId: 'R',
    });
    await s.allocator.allocateForRepayment(repayment);
    expect(s.balances.B).toBe(13_500_000);
    expect(s.balances.A).toBe(22_000_000);
    expect(s.balances.custody).toBe(0);
    expect(
      s.payments.rows.find((p: any) => p.type === 'INVESTOR_RETURN'),
    ).toMatchObject({ userId: 'B', status: 'COMPLETED' });
    expect(repayment.settlementAllocations[0]).toMatchObject({
      beneficiaryInvestorId: 'B',
      beneficiarySavingsAccountId: 'B',
      allocationVersion: 1,
    });
  });

  it('retries persisted historical interest to Seller even after its position is transferred', async () => {
    const s = await setup();
    s.seller.status = 'TRANSFERRED';
    s.seller.transferredPrincipal = d(22_000_000);
    s.balances.custody = 500_000;
    const repayment = await s.payments.create({
      id: 'old',
      loanId: 'L',
      status: 'COMPLETED',
      type: 'REPAYMENT',
      allocationStatus: 'FAILED',
      principalAmount: d(0),
      interestAmount: d(500_000),
      fineractRepaymentTransactionId: 'old-R',
      settlementAllocations: [
        {
          investmentId: 'A',
          principal: '0',
          interest: '500000',
          compensation: '0',
          beneficiaryInvestorId: 'A',
          beneficiarySavingsAccountId: 'A',
          allocationVersion: 1,
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    await s.allocator.allocateForRepayment(repayment);
    await s.allocator.allocateForRepayment(repayment);
    expect(s.balances.A).toBe(500_000);
    expect(s.balances.B).toBe(30_000_000);
    expect(s.balances.custody).toBe(0);
    expect(s.providerTransfers).toHaveLength(1);
    expect(s.seller.status).toBe('TRANSFERRED');
    expect(outstandingOwnershipCents(s.seller)).toBe(0n);
  });

  it('includes refunds and early settlement fees without loading loan details', async () => {
    const investments = memoryModel(),
      payments = memoryModel(),
      movements = memoryModel();
    await investments.create({
      id: 'x',
      investorId: 'A',
      amount: d(1000),
      status: 'CANCELLED',
      refundedAmount: d(1000),
    });
    await investments.create({
      id: 'y',
      investorId: 'A',
      amount: d(500),
      status: 'COMPLETED',
    });
    await payments.create({
      userId: 'A',
      investmentId: 'y',
      status: 'COMPLETED',
      type: 'INVESTOR_RETURN',
      principalAmount: d(500),
      amount: d(530),
      earlySettlementFeeAmount: d(10),
      interestAmount: d(20),
    });
    const portfolio: InvestmentService = await createTestService(
      InvestmentService,
      {
        Investment: investments,
        Payment: payments,
        FinancialMovement: movements,
      },
      [...INVESTMENT_READ_PROVIDERS],
    );
    expect(await portfolio.summary('A')).toMatchObject({
      totalInvested: 500,
      totalReceived: 1530,
      refundReceived: 1000,
      earlySettlementCompensation: 10,
      interestEarned: 20,
      totalCashReceived: 1530,
    });
    expect(await portfolio.summary('other')).toMatchObject({
      totalReceived: 0,
      activePrincipal: 0,
    });
  });

  it('separates sale proceeds from borrower principal in the actual portfolio response', async () => {
    const s = await setup();
    const r = await s.list();
    await s.buy(r.id);
    await s.payments.create({
      investmentId: 'A',
      loanId: 'L',
      userId: 'A',
      status: 'COMPLETED',
      type: 'INVESTOR_RETURN',
      amount: d(19_200_000),
      principalAmount: d(18_000_000),
      interestAmount: d(1_200_000),
    });
    const portfolio: InvestmentService = await createTestService(
      InvestmentService,
      {
        Investment: s.investments,
        Loan: s.loans,
        User: s.users,
        Payment: s.payments,
        FinancialMovement: s.movements,
      },
      [...INVESTMENT_READ_PROVIDERS],
    );
    // Mongo projection strips fields; this fixture supplies its equivalent document shape.
    s.loan.toJSON = () => ({ ...s.loan });
    const a = await portfolio.summary('A');
    const b = await portfolio.summary('B');
    expect(a).toMatchObject({
      principalReceived: 18_000_000,
      interestReceived: 1_200_000,
      transferSaleProceeds: 22_000_000,
      totalReceived: 19_200_000,
      totalCashReceived: 41_200_000,
      activePrincipal: 0,
    });
    expect(b).toMatchObject({
      primaryFundingContributed: 0,
      secondaryAcquisitionCost: 22_000_000,
      activePrincipal: 22_000_000,
    });
  });

  it('keeps primary funding reporting at 100M instead of 82M or 122M', async () => {
    const s = await setup();
    await s.investments.create({
      id: 'C',
      investorId: 'C',
      loanId: 'L',
      status: 'COMPLETED',
      amount: d(60_000_000),
      principalReturned: d(60_000_000),
    });
    const r = await s.list();
    await s.buy(r.id);
    const primary = await s.investments.find(PRIMARY_COMMITTED_FILTER).exec();
    expect(
      primary.reduce(
        (sum: number, p: any) => sum + Number(p.amount.toString()),
        0,
      ),
    ).toBe(100_000_000);
    expect(s.loan.fundedAmount.toString()).toBe('100000000.00');
    expect(PRIMARY_VOLUME_CONDITION.$and[1].$in?.[1]).toContain('TRANSFERRED');
    const portfolio: InvestmentService = await createTestService(
      InvestmentService,
      { Investment: s.investments },
      [...INVESTMENT_READ_PROVIDERS],
    );
    expect(
      (await portfolio.listForStaff({ page: 1, limit: 20 })).summary
        .committedAmount,
    ).toBe(100_000_000);
    const staff = await createTestService(StaffCustomerDirectoryService, {
      Investment: s.investments,
      User: {
        countDocuments: s.users.countDocuments.bind(s.users),
        aggregate: () => ({ exec: () => Promise.resolve([]) }),
      },
    });
    expect(
      (await staff.listInvestors(new StaffCustomerDirectoryQueryDto())).summary
        .totalInvestedAmount,
    ).toBe(100_000_000);
  });

  it('rejects the second 22M purchase from a 30M account at the authoritative debit', async () => {
    const s = await setup();
    const loan2 = await s.loans.create({ ...s.loan, id: 'L2' });
    const seller2 = await s.investments.create({
      ...s.seller,
      id: 'A2',
      loanId: loan2.id,
    });
    const r1 = await s.list();
    const r2 = await s.subject.createRequest('A', seller2.id, consent());
    const getAccount = s.fineract.getSavingsAccount;
    s.fineract.getSavingsAccount = async (id: string) => ({
      ...(await getAccount(id)),
      ...(id === 'B' ? { availableBalance: 30_000_000 } : {}),
    });
    const results = await Promise.allSettled([s.buy(r1.id), s.buy(r2.id)]);
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(
      (results.find((x) => x.status === 'rejected') as PromiseRejectedResult)
        .reason.code,
    ).toBe(ErrorCode.INSUFFICIENT_FUNDS);
    expect(s.balances.B).toBe(8_000_000);
    expect(s.balances.A).toBe(22_000_000);
    expect(s.balances.custody).toBe(0);
    expect(s.providerTransfers).toHaveLength(2);
    const failed = s.requests.rows.find((r: any) => r.status === 'FAILED');
    expect(failed).toBeDefined();
    expect(
      s.loans.rows.find((l: any) => l.id === failed.loanId)
        .repaymentOperationKey,
    ).toBeUndefined();
  });

  it('routes full payoff principal, due/accrued interest and compensation to Buyer after completed transfer', async () => {
    const s = await payoffSetup({
      principal: 22_000_000,
      dueInterest: 100_000,
      interest: 132_877,
    });
    s.investments.rows.length = 0;
    await s.investments.create({
      id: 'seller-old',
      investorId: 'A',
      loanId: 'loan-1',
      sourceSavingsAccountId: 'A',
      status: 'TRANSFERRED',
      amount: d(40_000_000),
      principalReturned: d(18_000_000),
      transferredPrincipal: d(22_000_000),
      refundedAmount: d(0),
    });
    await s.investments.create({
      id: 'buyer-new',
      investorId: 'B',
      loanId: 'loan-1',
      sourceSavingsAccountId: 'B',
      status: 'ACTIVE',
      amount: d(22_000_000),
      principalReturned: d(0),
      transferredPrincipal: d(0),
      refundedAmount: d(0),
    });
    const quote = await s.service.getPayoffQuote('borrower', 'loan-1');
    await s.confirm(quote);
    expect(s.balances.A).toBe(0);
    expect(s.balances.B).toBe(23_232_877);
    expect(s.balances.custody).toBe(0);
  });
});
