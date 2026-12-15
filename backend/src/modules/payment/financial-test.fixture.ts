import { createLoanFixture } from '@modules/loan/loan-test-fixture';
import { DEFAULT_EARLY_SETTLEMENT_POLICY } from '@modules/loan/early-settlement.policy';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import {
  toDecimal128,
  decimalToScaledInteger,
  scaledIntegerToDecimal,
} from '@common/utils/decimal.util';
import { PaymentService } from './payment.service';
import { InvestorRepaymentAllocationService } from './investor-repayment-allocation.service';

// Only persistence and provider transports are replaced. The quote, signed token,
// repayment orchestration, monetary transfer and investor allocation services run.
function matches(row: any, filter: any): boolean {
  return Object.entries(filter).every(([key, value]: [string, any]) => {
    if (key === '$or') return value.some((item: any) => matches(row, item));
    if (key === '$and') return value.every((item: any) => matches(row, item));
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('$in' in value) return value.$in.includes(row[key]);
      if ('$ne' in value)
        return Array.isArray(row[key])
          ? !row[key].includes(value.$ne)
          : row[key] !== value.$ne;
      if ('$exists' in value) return (row[key] !== undefined) === value.$exists;
      if ('$lt' in value) return row[key] < value.$lt;
      if ('$lte' in value) return row[key] <= value.$lte;
      if ('$gt' in value) return row[key] > value.$gt;
      if ('$regex' in value)
        return new RegExp(value.$regex).test(row[key] ?? '');
    }
    return value === null ? row[key] == null : row[key] === value;
  });
}
export function memoryModel() {
  const rows: any[] = [];
  const query = (operation: () => any): any => ({
    exec: async () => operation(),
    then(resolve: any, reject: any) {
      return Promise.resolve().then(operation).then(resolve, reject);
    },
    sort() {
      return this;
    },
    select() {
      return this;
    },
    lean() {
      return this;
    },
    session() {
      return this;
    },
  });
  let next = 0;
  const apply = (row: any, update: any) => {
    Object.assign(row, update.$set ?? {});
    for (const [key, value] of Object.entries(update.$addToSet ?? {})) {
      row[key] ??= [];
      if (!row[key].includes(value)) row[key].push(value);
    }
    for (const key of Object.keys(update.$unset ?? {})) delete row[key];
    for (const [key, value] of Object.entries(update.$inc ?? {})) {
      row[key] = scaledIntegerToDecimal(
        decimalToScaledInteger(row[key] ?? '0') +
          decimalToScaledInteger(value as any),
      );
    }
    return row;
  };
  const model: any = class {
    constructor(data: any) {
      Object.assign(
        this,
        {
          id: `id-${++next}`,
          createdAt: new Date(),
          settlementAllocations: null,
        },
        data,
      );
    }
    async save() {
      if (!rows.includes(this)) {
        for (const key of [
          'id',
          'idempotencyKey',
          'transferOriginId',
          'exitRequestId',
        ]) {
          if (
            (this as any)[key] &&
            rows.some((row) => row[key] === (this as any)[key])
          )
            throw { code: 11000 };
        }
        rows.push(this);
      }
      return this;
    }
  };
  model.rows = rows;
  model.findOne = (filter: any) =>
    query(() => rows.find((row) => matches(row, filter)) ?? null);
  model.exists = (filter: any) =>
    query(() => rows.some((row) => matches(row, filter)));
  model.countDocuments = (filter: any) =>
    query(() => rows.filter((row) => matches(row, filter)).length);
  model.distinct = (field: string, filter: any) =>
    query(() => [
      ...new Set(
        rows.filter((row) => matches(row, filter)).map((row) => row[field]),
      ),
    ]);
  const evaluate = (value: any, row: any): any => {
    if (typeof value === 'string' && value.startsWith('$'))
      return row[value.slice(1)];
    if (value && typeof value === 'object') {
      if ('$toDouble' in value) return Number(evaluate(value.$toDouble, row));
      if ('$ifNull' in value)
        return (
          evaluate(value.$ifNull[0], row) ?? evaluate(value.$ifNull[1], row)
        );
      if ('$eq' in value)
        return evaluate(value.$eq[0], row) === evaluate(value.$eq[1], row);
      if ('$in' in value)
        return evaluate(value.$in[1], row).includes(
          evaluate(value.$in[0], row),
        );
      if ('$and' in value)
        return value.$and.every((v: any) => evaluate(v, row));
      if ('$cond' in value)
        return evaluate(
          value.$cond[evaluate(value.$cond[0], row) ? 1 : 2],
          row,
        );
    }
    return value;
  };
  model.aggregate = (pipeline: any[]) =>
    query(() => {
      let result = [...rows];
      for (const stage of pipeline) {
        if (stage.$match)
          result = result.filter((row) => matches(row, stage.$match));
        if (stage.$group) {
          const grouped: any = { _id: null };
          for (const [field, expression] of Object.entries(stage.$group)) {
            if (field !== '_id')
              grouped[field] = result.reduce(
                (sum, row) =>
                  sum + Number(evaluate((expression as any).$sum, row)),
                0,
              );
          }
          result = [grouped];
        }
      }
      return result;
    });
  model.find = (filter: any) =>
    query(() => rows.filter((row) => matches(row, filter)));
  model.create = async (data: any) => {
    if (
      data.idempotencyKey &&
      rows.some((row) => row.idempotencyKey === data.idempotencyKey)
    )
      throw { code: 11000 };
    return new model(data).save();
  };
  model.updateOne = (filter: any, update: any) =>
    query(() => {
      const row = rows.find((item) => matches(item, filter));
      if (row) apply(row, update);
      return { modifiedCount: row ? 1 : 0 };
    });
  model.findOneAndUpdate = (filter: any, update: any) =>
    query(() => {
      const row = rows.find((item) => matches(item, filter));
      return row ? apply(row, update) : null;
    });
  return model;
}

export async function setup(
  options: {
    principal?: number;
    dueInterest?: number;
    interest?: number;
    penalty?: number;
    legacy?: boolean;
    platform?: number;
    firstDueDate?: number[];
    secondDueDate?: number[];
  } = {},
) {
  const principal = options.principal ?? 100_000_000;
  const interest = options.interest ?? 32_877;
  const penalty = options.penalty ?? 0;
  const payments = memoryModel(),
    loans = memoryModel(),
    investments = memoryModel(),
    movements = memoryModel();
  const policy = {
    ...structuredClone(DEFAULT_EARLY_SETTLEMENT_POLICY),
    investorSharePercent: 100 - (options.platform ?? 0),
    platformSharePercent: options.platform ?? 0,
    snapshotAt: '2026-01-01T00:00:00.000Z',
  };
  const loan = await loans.create({
    id: 'loan-1',
    borrowerId: 'borrower',
    status: 'ACTIVE',
    currency: 'VND',
    amount: toDecimal128(principal),
    outstandingPrincipal: toDecimal128(principal),
    fineractLoanId: 'core-1',
    actualDisbursementDate: new Date('2026-01-01'),
    earlySettlementPolicySnapshot: options.legacy ? null : policy,
  });
  const balances: Record<string, number> = {
    borrower: 200_000_000,
    custody: 0,
    platform: 0,
    A: 0,
    B: 0,
    C: 0,
  };
  const providerTransfers: any[] = [],
    providerTransactions: any[] = [];
  const fineract = {
    getSettlementSavingsAccountId: () => 'custody',
    getPlatformRevenueSavingsAccountId: () => 'platform',
    getLoan: jest.fn(async () => ({
      status: { code: 'loanStatusType.active' },
      timeline: {
        actualDisbursementDate: [2026, 1, 1],
        expectedMaturityDate: [2027, 1, 1],
      },
      repaymentSchedule: {
        periods: [
          {
            period: 1,
            dueDate: options.firstDueDate ?? [2026, 1, 1],
            principalDue: 0,
            interestDue: options.dueInterest ?? 0,
            interestPaid: 0,
          },
          {
            period: 2,
            dueDate: options.secondDueDate ?? [2027, 1, 1],
            principalDue: principal,
            interestDue: 12_000_000,
            interestPaid: 0,
          },
        ],
      },
    })),
    getLoanForeclosureTemplate: jest.fn(async () => ({
      amount: principal + interest + penalty,
      principalPortion: principal,
      interestPortion: interest,
      penaltyChargesPortion: penalty,
      feeChargesPortion: 0,
    })),
    listLoanTransactions: jest.fn(async () => providerTransactions),
    forecloseLoan: jest.fn(async (_loan: string, request: any) => {
      const tx = {
        id: '141',
        externalId: request.externalId,
        amount: principal + interest + penalty,
        principalPortion: principal,
        interestPortion: interest,
        penaltyChargesPortion: penalty,
        feeChargesPortion: 0,
      };
      providerTransactions.push(tx);
      return tx;
    }),
    getSavingsAccount: jest.fn(async (id: string) => ({
      id,
      clientId: id,
      active: true,
      currencyCode: 'VND',
      availableBalance: balances[id],
    })),
    findSavingsTransfer: jest.fn(
      async (input: any) =>
        providerTransfers.find(
          (tx) => tx.externalReference === input.externalReference,
        ) ?? null,
    ),
    transferSavingsFunds: jest.fn(async (input: any) => {
      balances[input.fromSavingsAccountId] -= input.amount;
      balances[input.toSavingsAccountId] += input.amount;
      const tx = {
        ...input,
        transactionId: `transfer-${providerTransfers.length + 1}`,
      };
      providerTransfers.push(tx);
      return tx;
    }),
  };
  const banking = {
    getDefaultBankAccount: async (id: string) => fineract.getSavingsAccount(id),
  };
  const financial = new FinancialMovementService(movements, fineract as any);
  for (const [id, share] of [
    ['A', 0.5],
    ['B', 0.3],
    ['C', 0.2],
  ] as const)
    await investments.create({
      id,
      investorId: id,
      loanId: loan.id,
      sourceSavingsAccountId: id,
      status: 'ACTIVE',
      amount: toDecimal128(principal * share),
      principalReturned: toDecimal128(0),
      interestReceived: toDecimal128(0),
      totalReceived: toDecimal128(0),
      refundedAmount: toDecimal128(0),
    });
  let failLocalPayout = false;
  const transactionManager = {
    runInTransaction: async (fn: any) => {
      if (failLocalPayout) {
        failLocalPayout = false;
        throw new Error('local database temporarily unavailable');
      }
      return fn(null);
    },
  };
  const allocation = new InvestorRepaymentAllocationService(
    payments,
    investments,
    loans,
    banking as any,
    fineract as any,
    financial,
    transactionManager as any,
  );
  const { service: loanService, deps } = await createLoanFixture({
    loans,
    payments,
    fineract,
    banking,
    movements: financial,
  });
  jest.spyOn(deps.servicing, 'syncLoanServicing').mockResolvedValue(null);
  const auth = {
    verifyTransactionPin: jest.fn(async () => true),
    verifySmartOtp: jest.fn(async () => true),
  };
  const service = new PaymentService(
    payments,
    movements,
    loans,
    memoryModel(),
    loanService,
    allocation,
    auth as any,
    { get: () => 'test-signing-secret' } as any,
  );
  const confirm = (quote: any, key = 'client-request-0001') =>
    service.requestFullPayoff('borrower', loan.id, {
      quoteToken: quote.quoteToken,
      idempotencyKey: key,
      smartOtp: '123456',
      transactionPin: '654321',
    });
  return {
    service,
    confirm,
    loan,
    payments,
    loans,
    investments,
    movements,
    fineract,
    allocation,
    balances,
    providerTransfers,
    providerTransactions,
    auth,
    failPayout: () => {
      failLocalPayout = true;
    },
  };
}
