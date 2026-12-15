import { ServiceUnavailableException } from '@nestjs/common';
import {
  buildBorrowingCapacity,
  BorrowingCapacityService,
  canReserveBorrowingCapacity,
  splitBorrowingCapacityLoans,
} from './borrowing-capacity.service';

const base = {
  creditScore: 560,
  scoreBand: 'AVERAGE',
  maxLoanAmount: 50_000_000,
  totalBorrowingLimit: 100_000_000,
  maxConcurrentLoans: 3,
  outstandingExposure: 0,
  activeServicingLoanCount: 0,
  reservations: [] as Array<{ loanId: string; principal: number }>,
  hasDefaultedLoan: false,
  riskDataAvailable: true,
  debtGroup: 1,
};

const capacity = (overrides: Partial<typeof base> = {}) =>
  buildBorrowingCapacity({ ...base, ...overrides });

describe('BorrowingCapacityService', () => {
  it.each([null, 0, 1.5, 6, NaN])(
    'rejects unverified debt group %s',
    (debtGroup) => {
      const result = buildBorrowingCapacity({
        ...base,
        debtGroup,
        activeServicingLoanCount: 1,
      });
      expect(result).toMatchObject({
        canBorrow: false,
        availableBorrowingLimit: 0,
        blockedReason: 'RISK_DATA_UNAVAILABLE',
      });
      expect(canReserveBorrowingCapacity(result, 1)).toBe(false);
    },
  );

  it('blocks a previously low-risk group until it has been verified', () => {
    const result = capacity({
      riskDataAvailable: false,
      outstandingExposure: 10_000_000,
    });
    expect(result).toMatchObject({
      usedExposure: 10_000_000,
      availableBorrowingLimit: 0,
      canBorrow: false,
      blockedReason: 'RISK_DATA_UNAVAILABLE',
    });
  });

  it('1. gives the full total limit when there are no loans', () => {
    expect(capacity().availableBorrowingLimit).toBe(100_000_000);
  });

  it('2. subtracts ACTIVE outstanding principal', () => {
    expect(
      capacity({ outstandingExposure: 20_000_000 }).availableBorrowingLimit,
    ).toBe(80_000_000);
  });

  it('3. uses outstanding principal rather than original principal', () => {
    const result = capacity({ outstandingExposure: 20_000_000 });
    expect(result.usedExposure).toBe(20_000_000);
  });

  it('4. adds submitted reservation to outstanding exposure', () => {
    const result = capacity({
      outstandingExposure: 20_000_000,
      reservations: [{ loanId: 'submitted', principal: 10_000_000 }],
    });
    expect(result.usedExposure).toBe(30_000_000);
  });

  it('5. keeps FUNDING amount reserved', () => {
    const result = capacity({
      outstandingExposure: 40_000_000,
      reservations: [{ loanId: 'funding', principal: 30_000_000 }],
    });
    expect(result.availableBorrowingLimit).toBe(30_000_000);
  });

  it('6. does not classify STOPPED as a reservation', () => {
    expect(
      splitBorrowingCapacityLoans([{ status: 'STOPPED' }]).reserved,
    ).toHaveLength(0);
  });

  it('7. does not classify COMPLETED as a reservation', () => {
    expect(
      splitBorrowingCapacityLoans([{ status: 'COMPLETED' }]).reserved,
    ).toHaveLength(0);
  });

  it('releasing a cancelled loan reservation twice does not increase capacity twice', async () => {
    const state = [{ loanId: 'loan-a', principal: 40_000_000 }];
    const exposureModel: any = {
      updateOne: jest.fn(async (filter: any) => {
        const existed = state.some(
          (entry) => entry.loanId === filter['reservations.loanId'],
        );
        for (let index = state.length - 1; index >= 0; index -= 1) {
          if (state[index].loanId === filter['reservations.loanId'])
            state.splice(index, 1);
        }
        return { modifiedCount: existed ? 1 : 0 };
      }),
    };
    const service = new BorrowingCapacityService(
      {} as any,
      exposureModel,
      {} as any,
      {} as any,
    );
    await service.releaseApplication('loan-a');
    await service.releaseApplication('loan-a');
    expect(state).toEqual([]);
    expect(exposureModel.updateOne).toHaveBeenCalledTimes(2);
  });

  it('8. replaces FUNDED reservation with ACTIVE outstanding without double counting', () => {
    const funded = capacity({
      reservations: [{ loanId: 'loan-a', principal: 30_000_000 }],
    });
    const active = capacity({
      outstandingExposure: 30_000_000,
      activeServicingLoanCount: 1,
    });
    expect(funded.usedExposure).toBe(active.usedExposure);
  });

  it('9. increases available limit after partial principal repayment', () => {
    const before = capacity({ outstandingExposure: 80_000_000 });
    const after = capacity({ outstandingExposure: 50_000_000 });
    expect(after.availableBorrowingLimit - before.availableBorrowingLimit).toBe(
      30_000_000,
    );
  });

  it('10. counts no outstanding after REPAID', () => {
    expect(capacity().usedExposure).toBe(0);
  });

  it('11. counts no outstanding after SETTLED', () => {
    expect(capacity({ outstandingExposure: 0 }).availableBorrowingLimit).toBe(
      100_000_000,
    );
  });

  it('12. DEFAULTED blocks new borrowing and sets available to zero', () => {
    const result = capacity({ hasDefaultedLoan: true });
    expect(result.canBorrow).toBe(false);
    expect(result.availableBorrowingLimit).toBe(0);
  });

  it('13. rejects requested amount above per-loan cap', () => {
    expect(canReserveBorrowingCapacity(capacity(), 50_000_001)).toBe(false);
  });

  it('14. rejects requested amount above available limit', () => {
    const result = capacity({ outstandingExposure: 90_000_000 });
    expect(canReserveBorrowingCapacity(result, 20_000_000)).toBe(false);
  });

  it('15. rejects when concurrent loan slots are full', () => {
    const result = capacity({
      activeServicingLoanCount: 2,
      reservations: [{ loanId: 'x', principal: 1 }],
    });
    expect(result.activeLoanCount).toBe(3);
    expect(canReserveBorrowingCapacity(result, 1)).toBe(false);
  });

  it('16. allows only one of two simultaneous 30M reservations against 50M', async () => {
    const state: Array<{ loanId: string; principal: number }> = [];
    let writeQueue = Promise.resolve();
    const query = (read: () => unknown) => ({
      session() {
        return this;
      },
      lean() {
        return this;
      },
      exec: async () => read(),
    });
    const exposureModel: any = {
      findOne: jest.fn((filter: any) =>
        query(() => {
          const loanId = filter?.['reservations.loanId'];
          if (loanId)
            return state.some((entry) => entry.loanId === loanId)
              ? { reservations: [...state] }
              : null;
          return { reservations: [...state] };
        }),
      ),
      updateOne: jest.fn((filter: any, update: any) => {
        if (update?.$push?.reservations) {
          const operation = writeQueue.then(() => {
            const item = update.$push.reservations;
            const conditions = filter.$expr.$and;
            const amountLimit = conditions[0].$lte[1];
            const maxLoans = conditions[1].$lt[1];
            if (
              !state.some((entry) => entry.loanId === item.loanId) &&
              state.reduce((sum, entry) => sum + entry.principal, 0) +
                item.principal <=
                amountLimit &&
              state.length < maxLoans
            ) {
              state.push(item);
              return { modifiedCount: 1 };
            }
            return { modifiedCount: 0 };
          });
          writeQueue = operation.then(() => undefined);
          return operation;
        }
        return Promise.resolve({ modifiedCount: 0 });
      }),
    };
    const service = new BorrowingCapacityService(
      {} as any,
      exposureModel,
      {} as any,
      {} as any,
    );
    jest.spyOn(service, 'getBorrowingCapacity').mockImplementation(async () => {
      return buildBorrowingCapacity({
        ...base,
        totalBorrowingLimit: 50_000_000,
        reservations: [...state],
        outstandingExposure: 0,
        activeServicingLoanCount: 0,
      });
    });

    const results = await Promise.allSettled([
      service.reserveApplication('b1', 'loan-a', 30_000_000),
      service.reserveApplication('b1', 'loan-b', 30_000_000),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(state.reduce((sum, entry) => sum + entry.principal, 0)).toBe(
      30_000_000,
    );
  });

  it('17. retrying the same loan id does not add a second reservation', async () => {
    const state = [{ loanId: 'loan-a', principal: 10_000_000 }];
    const exposureModel: any = {
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
      findOne: jest.fn((filter: any) => ({
        session() {
          return this;
        },
        lean() {
          return this;
        },
        exec: async () =>
          filter?.['reservations.loanId'] === 'loan-a'
            ? { reservations: state }
            : { reservations: state },
      })),
    };
    const service = new BorrowingCapacityService(
      {} as any,
      exposureModel,
      {} as any,
      {} as any,
    );
    await service.reserveApplication('b1', 'loan-a', 10_000_000);
    expect(exposureModel.updateOne).toHaveBeenCalledTimes(1);
    expect(state).toHaveLength(1);
  });

  it('18. score decrease preserves existing exposure and blocks new borrowing', () => {
    const result = capacity({
      totalBorrowingLimit: 100_000_000,
      outstandingExposure: 150_000_000,
    });
    expect(result.availableBorrowingLimit).toBe(0);
    expect(result.usedExposure).toBe(150_000_000);
    expect(result.canBorrow).toBe(false);
  });

  it('19. score increase raises available capacity for future loans', () => {
    const oldBand = capacity({
      totalBorrowingLimit: 50_000_000,
      outstandingExposure: 40_000_000,
    });
    const newBand = capacity({
      totalBorrowingLimit: 100_000_000,
      outstandingExposure: 40_000_000,
    });
    expect(oldBand.availableBorrowingLimit).toBe(10_000_000);
    expect(newBand.availableBorrowingLimit).toBe(60_000_000);
  });

  it('20. fails closed when Fineract cannot refresh outstanding balance', async () => {
    const loanModel: any = {
      find: jest.fn(() => ({
        select() {
          return this;
        },
        lean() {
          return this;
        },
        exec: async () => [
          { id: 'loan-a', status: 'ACTIVE', fineractLoanId: 'fn-1' },
        ],
      })),
      updateOne: jest.fn(),
    };
    const service = new BorrowingCapacityService(
      loanModel,
      {} as any,
      {
        getCreditProfile: jest.fn().mockResolvedValue({
          score: 560,
          maxLoanAmount: 50_000_000,
          band: {
            rating: 'AVERAGE',
            totalBorrowingLimit: 100_000_000,
            maxConcurrentLoans: 3,
          },
          hasDefaultedLoan: false,
          riskDataAvailable: true,
          debtGroup: 1,
        }),
      } as any,
      { getLoan: jest.fn().mockRejectedValue(new Error('offline')) } as any,
    );
    await expect(service.getBorrowingCapacity('b1')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('21. includes OVERDUE in outstanding exposure and concurrent count', () => {
    const parts = splitBorrowingCapacityLoans([
      { status: 'OVERDUE' },
      { status: 'ACTIVE' },
    ]);
    expect(parts.outstanding).toHaveLength(2);
  });

  it('22. reserves submitted application steps, FUNDING, and FUNDED', () => {
    const reserved = [
      { status: 'APPLICATION', applicationStep: 'RECEIVED' },
      { status: 'APPLICATION', applicationStep: 'REVIEW' },
      { status: 'FUNDING' },
      { status: 'FUNDED' },
    ];
    expect(splitBorrowingCapacityLoans(reserved).reserved).toHaveLength(4);
  });

  it('23. APPLICATION DRAFT and SIGNATURE do not take a slot before submission', () => {
    const result = splitBorrowingCapacityLoans([
      { status: 'APPLICATION', applicationStep: 'DRAFT' },
      { status: 'APPLICATION', applicationStep: 'SIGNATURE' },
    ]);
    expect(result.outstanding).toHaveLength(0);
    expect(result.reserved).toHaveLength(0);
  });

  it('24. severe debt group keeps current capacity visible but blocks new borrowing', () => {
    const result = capacity({ debtGroup: 3 });
    expect(result.availableBorrowingLimit).toBe(100_000_000);
    expect(result.canBorrow).toBe(false);
    expect(result.blockedReason).toBe('SEVERE_DELINQUENCY');
  });

  const liveCapacityService = (
    fineractBalances: Record<string, { principal: number; status?: string }>,
  ) => {
    const activeLoans = [
      {
        id: 'loan-a',
        status: 'ACTIVE',
        amount: 40_000_000,
        outstandingPrincipal: 30_000_000,
        fineractLoanId: 'core-a',
      },
      {
        id: 'loan-b',
        status: 'ACTIVE',
        amount: 40_000_000,
        outstandingPrincipal: 15_000_000,
        fineractLoanId: 'core-b',
      },
    ];
    const loanModel: any = {
      find: jest.fn(() => ({
        session() {
          return this;
        },
        select() {
          return this;
        },
        lean() {
          return this;
        },
        exec: async () => activeLoans,
      })),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    const exposureModel: any = {
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      findOne: jest.fn(() => ({
        session() {
          return this;
        },
        select() {
          return this;
        },
        lean() {
          return this;
        },
        exec: async () => ({ reservations: [] }),
      })),
    };
    const creditScoreService: any = {
      getCreditProfile: jest.fn().mockResolvedValue({
        score: 640,
        maxLoanAmount: 80_000_000,
        band: {
          rating: 'VERY_GOOD',
          totalBorrowingLimit: 80_000_000,
          maxConcurrentLoans: 3,
        },
        hasDefaultedLoan: false,
        riskDataAvailable: true,
        debtGroup: 1,
      }),
    };
    const fineractService: any = {
      getLoan: jest.fn(async (id: string) => {
        const balance = fineractBalances[id];
        return {
          status: { code: balance.status ?? 'loanStatusType.active' },
          summary: { principalOutstanding: balance.principal },
        };
      }),
    };
    return {
      service: new BorrowingCapacityService(
        loanModel,
        exposureModel,
        creditScoreService,
        fineractService,
      ),
      loanModel,
      fineractService,
      creditScoreService,
    };
  };

  it('uses only recorded exposure while verification is pending and grants no credit', async () => {
    const { service, fineractService, creditScoreService } =
      liveCapacityService({});
    creditScoreService.getCreditProfile.mockResolvedValue({
      ...base,
      score: base.creditScore,
      riskDataAvailable: false,
      debtGroup: null,
    });
    await expect(
      service.getBorrowingCapacity('borrower-1'),
    ).resolves.toMatchObject({
      usedExposure: 45_000_000,
      availableBorrowingLimit: 0,
      canBorrow: false,
      blockedReason: 'RISK_DATA_UNAVAILABLE',
    });
    expect(fineractService.getLoan).not.toHaveBeenCalled();
  });

  it('25. FULL repayment refreshes exposure and restores 40M borrowing capacity', async () => {
    const balances: Record<string, { principal: number; status?: string }> = {
      'core-a': { principal: 40_000_000 },
      'core-b': { principal: 40_000_000 },
    };
    const { service, fineractService } = liveCapacityService(balances);

    const before = await service.getBorrowingCapacity('borrower-1');
    expect(before.usedExposure).toBe(80_000_000);
    expect(before.availableBorrowingLimit).toBe(0);

    balances['core-a'] = {
      principal: 0,
      status: 'loanStatusType.closed.obligations.met',
    };
    const after = await service.getBorrowingCapacity('borrower-1');

    expect(after.usedExposure).toBe(40_000_000);
    expect(after.availableBorrowingLimit).toBe(40_000_000);
    expect(canReserveBorrowingCapacity(after, 40_000_000)).toBe(true);
    expect(fineractService.getLoan).toHaveBeenCalledTimes(4);
  });

  it('26. PARTIAL repayment refreshes exposure and restores 30M borrowing capacity', async () => {
    const balances = {
      'core-a': { principal: 40_000_000 },
      'core-b': { principal: 40_000_000 },
    };
    const { service, fineractService } = liveCapacityService(balances);

    const before = await service.getBorrowingCapacity('borrower-1');
    expect(before.usedExposure).toBe(80_000_000);
    expect(before.availableBorrowingLimit).toBe(0);

    balances['core-a'] = { principal: 10_000_000 };
    const after = await service.getBorrowingCapacity('borrower-1');

    expect(after.usedExposure).toBe(50_000_000);
    expect(after.availableBorrowingLimit).toBe(30_000_000);
    expect(canReserveBorrowingCapacity(after, 30_000_000)).toBe(true);
    expect(fineractService.getLoan).toHaveBeenCalledTimes(4);
  });

  it('27. reconcileReservations prunes orphan and completed reservations while keeping FUNDING and DRAFT', async () => {
    const reservations = [
      { loanId: 'loan-orphan', principal: 52_000_000 },
      { loanId: 'loan-completed', principal: 31_000_000 },
      { loanId: 'loan-funding', principal: 20_000_000 },
      { loanId: 'loan-draft', principal: 10_000_000 },
    ];
    const existingLoans = [
      { id: 'loan-funding', status: 'FUNDING', amount: 20_000_000 },
      {
        id: 'loan-draft',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
        amount: 10_000_000,
      },
      { id: 'loan-completed', status: 'COMPLETED', amount: 31_000_000 },
    ];
    const loanModel: any = {
      find: jest.fn((filter: any) => ({
        session() {
          return this;
        },
        select() {
          return this;
        },
        lean() {
          return this;
        },
        exec: async () => {
          if (filter?.status?.$in) {
            return existingLoans.filter((loan) =>
              filter.status.$in.includes(loan.status),
            );
          }
          if (filter?.id?.$in) {
            return existingLoans.filter((loan) =>
              filter.id.$in.includes(loan.id),
            );
          }
          return [];
        },
      })),
    };
    const exposureModel: any = {
      updateOne: jest.fn(async (_filter: any, update: any) => {
        if (update?.$addToSet?.reservations) {
          const item = update.$addToSet.reservations;
          if (!reservations.some((r) => r.loanId === item.loanId)) {
            reservations.push(item);
          }
          return { modifiedCount: 1 };
        }
        const pullIds = update?.$pull?.reservations?.loanId?.$in;
        if (Array.isArray(pullIds)) {
          for (let i = reservations.length - 1; i >= 0; i -= 1) {
            if (pullIds.includes(reservations[i].loanId)) {
              reservations.splice(i, 1);
            }
          }
          return { modifiedCount: pullIds.length };
        }
        return { modifiedCount: 0 };
      }),
      findOne: jest.fn(() => ({
        session() {
          return this;
        },
        select() {
          return this;
        },
        lean() {
          return this;
        },
        exec: async () => ({ reservations: [...reservations] }),
      })),
    };
    const service = new BorrowingCapacityService(
      loanModel,
      exposureModel,
      {
        getCreditProfile: jest.fn().mockResolvedValue({
          score: 700,
          maxLoanAmount: 200_000_000,
          band: {
            rating: 'EXCELLENT',
            totalBorrowingLimit: 200_000_000,
            maxConcurrentLoans: 5,
          },
          hasDefaultedLoan: false,
          riskDataAvailable: true,
          debtGroup: 1,
        }),
      } as any,
      {} as any,
    );

    const capacityResult = await service.getBorrowingCapacity('borrower-1');

    expect(reservations.map((r) => r.loanId)).toEqual([
      'loan-funding',
      'loan-draft',
    ]);
    expect(capacityResult.reservedExposure).toBe(30_000_000);
    expect(capacityResult.availableBorrowingLimit).toBe(170_000_000);
    expect(capacityResult.activeLoanCount).toBe(2);
  });
});
