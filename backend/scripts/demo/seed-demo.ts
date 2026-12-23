import 'dotenv/config';

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';

import { AppModule } from '../../src/app.module';
import { FineractService } from '../../src/modules/fineract/fineract.service';
import { SavingsAccount } from '../../src/modules/fineract/schemas/savings-account.schema';
import { User } from '../../src/modules/users/schemas/user.schema';
import { SmartOtpCredential } from '../../src/modules/auth/schemas/smart-otp-credential.schema';
import { Pbkdf2PasswordHasher } from '../../src/common/utils/pbkdf2-password-hasher.service';
import { EkycProfile } from '../../src/modules/ekyc/schemas/ekyc-profile.schema';
import { Loan } from '../../src/modules/loan/schemas/loan.schema';
import { Investment } from '../../src/modules/investment/schemas/investment.schema';
import { InvestorAcceptance } from '../../src/modules/investment/schemas/investor-acceptance.schema';
import { RefundBatch } from '../../src/modules/investment/schemas/refund-batch.schema';
import { RefundItem } from '../../src/modules/investment/schemas/refund-item.schema';
import { Contract } from '../../src/modules/contract/schemas/contract.schema';
import { FinancialMovement } from '../../src/modules/financial-movement/schemas/financial-movement.schema';
import { FinancialMovementService } from '../../src/modules/financial-movement/financial-movement.service';
import { OverdueLedger } from '../../src/modules/loan/schemas/overdue-ledger.schema';
import { OverdueServicingService } from '../../src/modules/loan/overdue-servicing.service';
import { FundingLifecycleService } from '../../src/modules/loan/funding-lifecycle.service';
import { LoanService } from '../../src/modules/loan/loan.service';
import { PlatformFeePolicyService } from '../../src/modules/loan/platform-fee-policy.service';
import { PlatformFeeSettlementService } from '../../src/modules/loan/platform-fee-settlement.service';
import { PlatformFeeTransaction } from '../../src/modules/loan/schemas/platform-fee-transaction.schema';
import { BorrowerCreditExposure } from '../../src/modules/loan/schemas/borrower-credit-exposure.schema';
import type { OverdueConfiguration } from '../../src/modules/system-settings/overdue-policy.types';
import { DEFAULT_OVERDUE_CONFIGURATION } from '../../src/modules/system-settings/overdue-policy.types';
import { OverduePolicyService } from '../../src/modules/system-settings/overdue-policy.service';
import { SystemSettingsService } from '../../src/modules/system-settings/system-settings.service';
import { DEFAULT_PLATFORM_FEE_POLICY } from '../../src/modules/loan/platform-fee-policy';
import { repaymentProduct } from '../../src/modules/loan/loan-schedule-input';
import { toDecimal128 } from '../../src/common/utils/decimal.util';
import { encodeCrockfordBase32, isEntityIdentifier } from '../../src/common/utils/id-generator';

/**
 * Re-runnable local demo seed.
 *
 * This file deliberately lives under scripts/ and does not alter runtime
 * business logic. Provider balances are changed only through the existing
 * FinancialMovementService/Fineract adapter, and the funding-expiry case is
 * completed by FundingLifecycleService.
 */

export const DEMO_REFERENCE_DATE = process.env.DEMO_REFERENCE_DATE ?? '2026-09-29';
const BASELINE_INVESTOR_BALANCE = 100_000_000;
const BASELINE_BORROWER_BALANCE = 0;
const CURRENCY = 'VND';
const PRODUCT_ID = 2;
const PRODUCT_RATE = 1.2;
const PRODUCT_TERM_MONTHS = 12;
const PRODUCT_REPAYMENTS = 12;
const DEMO_PROVIDER_SEED_VERSION = 'monthly-v4-actual-balance';

type DemoCase =
  | 'FUNDING'
  | 'ACTIVE'
  | 'REPAYMENT'
  | 'PAYOFF'
  | 'OVERDUE'
  | 'PRE_DEFAULT'
  | 'DEFAULTED'
  | 'FUNDING_EXPIRED'
  | 'PLATFORM_FEE';

const CASES: Record<DemoCase, string> = {
  FUNDING: 'DEMO-FUNDING',
  ACTIVE: 'DEMO-NORMAL',
  REPAYMENT: 'DEMO-MULTI-MISSED',
  PAYOFF: 'DEMO-EARLY-PAYOFF-3D',
  OVERDUE: 'DEMO-OVERDUE-PENALTY',
  PRE_DEFAULT: 'DEMO-PRE-DEFAULT',
  DEFAULTED: 'DEMO-DEFAULTED',
  FUNDING_EXPIRED: 'DEMO-FUNDING-EXPIRED',
  PLATFORM_FEE: 'DEMO-PLATFORM-FEE',
};

const LEGACY_DEMO_LABELS = [
  'DEMO-ACTIVE',
  'DEMO-REPAYMENT',
  'DEMO-PAYOFF',
  'DEMO-OVERDUE',
] as const;

const DEMO_CASE_KEYS: readonly DemoCase[] = [
  'FUNDING',
  'ACTIVE',
  'REPAYMENT',
  'PAYOFF',
  'OVERDUE',
  'PRE_DEFAULT',
  'DEFAULTED',
  'FUNDING_EXPIRED',
  'PLATFORM_FEE',
];

/**
 * The first demo version used values such as `loan_demo_overdue`. Those are
 * useful labels but are not public loan identifiers, so the controller quite
 * correctly rejected them before the detail service ran. Keep the IDs stable
 * across reruns while making them valid TypeIDs.
 */
function stableDemoLoanId(caseKey: DemoCase): string {
  const digest = createHash('sha256')
    .update(`KLTN-DEMO-LOAN:${caseKey}`)
    .digest()
    .subarray(0, 16);
  return `loan_${encodeCrockfordBase32(digest)}`;
}

const LOAN_IDS = Object.fromEntries(
  DEMO_CASE_KEYS.map((caseKey) => [caseKey, stableDemoLoanId(caseKey)]),
) as Record<DemoCase, string>;

const DEMO_REFERENCE_SUFFIXES: Record<DemoCase, string> = {
  FUNDING: 'FUNDNG',
  ACTIVE: 'ACTVEX',
  REPAYMENT: 'REPAYM',
  PAYOFF: 'PAYOFF',
  OVERDUE: 'OVRDUE',
  PRE_DEFAULT: 'PREDEF',
  DEFAULTED: 'DEFAUL',
  FUNDING_EXPIRED: 'EXPRFD',
  PLATFORM_FEE: 'PLTFEE',
};

function demoLoanReferenceCode(caseKey: DemoCase): string {
  const datePart = DEMO_REFERENCE_DATE.replace(/-/g, '').slice(2);
  return `LN-${datePart}-${DEMO_REFERENCE_SUFFIXES[caseKey]}`;
}

type Context = {
  app: any;
  demoRunId: string;
  config: ConfigService;
  connection: Connection;
  users: Model<User>;
  smartOtp: Model<SmartOtpCredential>;
  ekyc: Model<EkycProfile>;
  savings: Model<SavingsAccount>;
  loans: Model<Loan>;
  investments: Model<Investment>;
  acceptances: Model<InvestorAcceptance>;
  contracts: Model<Contract>;
  movements: Model<FinancialMovement>;
  batches: Model<RefundBatch>;
  items: Model<RefundItem>;
  ledger: Model<OverdueLedger>;
  feeTransactions: Model<PlatformFeeTransaction>;
  exposures: Model<BorrowerCreditExposure>;
  fineract: FineractService;
  financial: FinancialMovementService;
  overdue: OverdueServicingService;
  funding: FundingLifecycleService;
  loanService: LoanService;
  feePolicy: PlatformFeePolicyService;
  feeSettlement: PlatformFeeSettlementService;
  overduePolicy: OverduePolicyService;
  settings: SystemSettingsService;
};

type Baseline = {
  borrower: any;
  investor: any;
  borrowerAccount: any;
  investorAccount: any;
  settlementAccount: any;
  revenueAccount: any;
};

function model<T>(app: any, name: string): Model<T> {
  return app.get(getModelToken(name)) as Model<T>;
}

function dateOnly(value: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid demo date: ${value}`);
  return date;
}

type DemoJourney = {
  submittedAt: Date;
  assessedAt: Date;
  approvedAt: Date;
  fundingStartedAt: Date;
  fundedAt: Date | null;
  disbursedAt: Date | null;
  activatedAt: Date | null;
};

function addDays(value: Date, days: number): Date {
  return new Date(value.getTime() + days * 86_400_000);
}

function addMonthsClamped(value: Date, months: number): Date {
  const result = new Date(value);
  const originalDay = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(originalDay, lastDay));
  return result;
}

/**
 * Build deterministic event dates for the demo. Mongo's createdAt is the
 * seed execution time and therefore is deliberately not used as a lifecycle
 * milestone. A partially funded loan stops at fundingStartedAt; a funded
 * loan has the complete prefix through activation.
 */
function demoJourney(
  caseKey: DemoCase,
  disbursementDate: Date,
  fundingStartedAt?: Date,
): DemoJourney {
  if (caseKey === 'FUNDING' || caseKey === 'FUNDING_EXPIRED') {
    const fundingStart = fundingStartedAt ?? disbursementDate;
    return {
      submittedAt: addDays(fundingStart, -2),
      assessedAt: addDays(fundingStart, -1),
      approvedAt: fundingStart,
      fundingStartedAt: fundingStart,
      fundedAt: null,
      disbursedAt: null,
      activatedAt: null,
    };
  }
  const fundedAt = addDays(disbursementDate, -1);
  const fundingStart = addDays(disbursementDate, -4);
  const assessedAt = addDays(disbursementDate, -5);
  return {
    submittedAt: addDays(disbursementDate, -6),
    assessedAt,
    approvedAt: fundingStart,
    fundingStartedAt: fundingStart,
    fundedAt,
    disbursedAt: disbursementDate,
    activatedAt: disbursementDate,
  };
}

function formatFineractDate(date: Date): string {
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function decimal(value: number | string, scale = 2): Types.Decimal128 {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) throw new Error(`Invalid demo decimal: ${value}`);
  return toDecimal128(Number(numeric.toFixed(scale)), scale);
}

function number(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
}

function hash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function providerReference(ctx: Context, idempotencyKey: string): string {
  return `p2p-demo:${ctx.demoRunId}:${hash(idempotencyKey).slice(0, 32)}`;
}

function coreDate(value: unknown): Date | null {
  if (!Array.isArray(value) || value.length < 3) return null;
  const date = new Date(Date.UTC(Number(value[0]), Number(value[1]) - 1, Number(value[2])));
  return Number.isNaN(date.getTime()) ? null : date;
}

function assertLocalUrl(value: string | undefined, label: string): void {
  if (!value) throw new Error(`ABORTED: ${label} is required`);
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new Error(`ABORTED: invalid ${label}`); }
  if (!['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)) {
    throw new Error(`ABORTED: ${label} must point to localhost/127.0.0.1 for demo seed`);
  }
}

export function assertDemoEnvironment(): void {
  const nodeEnv = String(process.env.NODE_ENV ?? 'development').toLowerCase();
  const appEnv = String(process.env.APP_ENV ?? process.env.APP_ENVIRONMENT ?? 'development').toLowerCase();
  const identityProvider = String(process.env.IDENTITY_PROVIDER ?? 'development').toLowerCase();
  const fineractProvider = String(process.env.FINERACT_PROVIDER ?? 'development').toLowerCase();
  if (nodeEnv === 'production' || appEnv === 'production') {
    throw new Error('ABORTED: demo seed is disabled in production');
  }
  if (!['development', 'dev', 'test', 'local'].includes(nodeEnv)) {
    throw new Error(`ABORTED: NODE_ENV=${nodeEnv} is not a local/dev/test environment`);
  }
  if (!['development', 'test', 'local'].includes(identityProvider)) {
    throw new Error(`ABORTED: IDENTITY_PROVIDER=${identityProvider} is not a test provider`);
  }
  if (!['development', 'test', 'local', 'fineract'].includes(fineractProvider)) {
    throw new Error(`ABORTED: FINERACT_PROVIDER=${fineractProvider} is not allowed for demo seed`);
  }
  assertLocalUrl(process.env.MONGODB_URI, 'MONGODB_URI');
  if (fineractProvider === 'fineract') assertLocalUrl(process.env.FINERACT_BASE_URL, 'FINERACT_BASE_URL');
}

function persistEnvValue(key: string, value: string): void {
  const envPath = join(process.cwd(), '.env');
  if (!existsSync(envPath)) return;
  const source = readFileSync(envPath, 'utf8');
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  writeFileSync(envPath, pattern.test(source) ? source.replace(pattern, line) : `${source.trimEnd()}\n${line}\n`);
}

async function createContext(): Promise<Context> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  return {
    app,
    demoRunId: process.env.DEMO_RUN_ID ?? `${Date.now()}-${process.pid}`,
    config: app.get(ConfigService),
    connection: app.get<Connection>(getConnectionToken()),
    users: model<User>(app, User.name),
    smartOtp: model<SmartOtpCredential>(app, SmartOtpCredential.name),
    ekyc: model<EkycProfile>(app, EkycProfile.name),
    savings: model<SavingsAccount>(app, SavingsAccount.name),
    loans: model<Loan>(app, Loan.name),
    investments: model<Investment>(app, Investment.name),
    acceptances: model<InvestorAcceptance>(app, InvestorAcceptance.name),
    contracts: model<Contract>(app, Contract.name),
    movements: model<FinancialMovement>(app, FinancialMovement.name),
    batches: model<RefundBatch>(app, RefundBatch.name),
    items: model<RefundItem>(app, RefundItem.name),
    ledger: model<OverdueLedger>(app, OverdueLedger.name),
    feeTransactions: model<PlatformFeeTransaction>(app, PlatformFeeTransaction.name),
    exposures: model<BorrowerCreditExposure>(app, BorrowerCreditExposure.name),
    fineract: app.get(FineractService),
    financial: app.get(FinancialMovementService),
    overdue: app.get(OverdueServicingService),
    funding: app.get(FundingLifecycleService),
    loanService: app.get(LoanService),
    feePolicy: app.get(PlatformFeePolicyService),
    feeSettlement: app.get(PlatformFeeSettlementService),
    overduePolicy: app.get(OverduePolicyService),
    settings: app.get(SystemSettingsService),
  };
}

async function assertBaseline(ctx: Context): Promise<Baseline> {
  const users = await ctx.users.find({}).lean().exec();
  if (users.length !== 2) throw new Error(`Baseline must contain exactly 2 users; found ${users.length}`);
  const borrower = users.find((user) => user.primaryRole === 'BORROWER' && /^\+84900000001$/.test(user.phoneNumber));
  const investor = users.find((user) => user.primaryRole === 'INVESTOR' && /^\+84900000002$/.test(user.phoneNumber));
  if (!borrower || !investor) {
    throw new Error('Baseline users not found by project phone normalization (borrower +84900000001, investor +84900000002)');
  }
  for (const [label, user] of [['borrower', borrower], ['investor', investor]] as const) {
    if (user.status !== 'ACTIVE' || user.enabled !== true || user.ekycStatus !== 'APPROVED') {
      throw new Error(`Baseline ${label} must be ACTIVE, enabled and eKYC APPROVED`);
    }
    const ekyc = await ctx.ekyc.findOne({ userId: user.id, status: 'APPROVED' }).lean().exec();
    if (!ekyc) throw new Error(`Baseline ${label} has no APPROVED eKYC profile`);
  }
  const investorOtp = await ctx.smartOtp.findOne({ userId: investor.id, status: 'ACTIVE' }).lean().exec();
  const investorWithPin = await ctx.users.findOne({ id: investor.id }).select('+transactionPinHash').lean().exec();
  if (!investorOtp || !investorWithPin?.transactionPinHash) {
    throw new Error('Baseline investor must have ACTIVE Smart OTP and a transaction PIN');
  }
  if (!(await new Pbkdf2PasswordHasher().compare('123456', investorWithPin.transactionPinHash))) {
    throw new Error('Baseline investor transaction PIN must be 123456');
  }
  const [borrowerAccounts, investorAccounts] = await Promise.all([
    ctx.savings.find({ userId: borrower.id, isDefault: true, status: 'ACTIVE' }).lean().exec(),
    ctx.savings.find({ userId: investor.id, isDefault: true, status: 'ACTIVE' }).lean().exec(),
  ]);
  if (borrowerAccounts.length !== 1 || investorAccounts.length !== 1) {
    throw new Error('Each baseline user must have exactly one active default savings account');
  }
  const [borrowerAccount, investorAccount] = await Promise.all([
    ctx.fineract.getSavingsAccount(String(borrowerAccounts[0].fineractSavingsAccountId)),
    ctx.fineract.getSavingsAccount(String(investorAccounts[0].fineractSavingsAccountId)),
  ]);
  const settlementAccount = await ctx.fineract.getSavingsAccount(ctx.fineract.getSettlementSavingsAccountId());
  const revenueAccount = await ctx.fineract.getSavingsAccount(ctx.fineract.getPlatformRevenueSavingsAccountId());
  if (!borrowerAccount || !investorAccount || !settlementAccount || !revenueAccount) {
    throw new Error('Fineract baseline savings accounts are not reachable');
  }
  const active = (account: any) => account?.active === true || String(account?.status ?? '').toUpperCase() === 'ACTIVE';
  if (!active(borrowerAccount) || !active(investorAccount) || !active(settlementAccount) || !active(revenueAccount)) {
    throw new Error('Baseline savings accounts must be ACTIVE');
  }
  if (borrowerAccount.currencyCode !== CURRENCY || investorAccount.currencyCode !== CURRENCY || settlementAccount.currencyCode !== CURRENCY || revenueAccount.currencyCode !== CURRENCY) {
    throw new Error('Baseline savings accounts must use VND');
  }
  return { borrower, investor, borrowerAccount, investorAccount, settlementAccount, revenueAccount };
}

async function ensureDemoPolicies(ctx: Context): Promise<OverdueConfiguration> {
  const staffId = process.env.DEMO_SETTINGS_ACTOR_ID ?? 'DEMO-SEED';
  const overdueSection = await ctx.overduePolicy.getOverdueSettingsSection();
  let policy = overdueSection.value;
  // Bootstrap the demo policy from the canonical tier ranges. The DEFAULTED
  // tier's minOverdueDays determines the default threshold; no separate demo
  // threshold is accepted or persisted.
  if (!overdueSection.updatedAt) {
    const desired = {
      ...DEFAULT_OVERDUE_CONFIGURATION,
      tiers: DEFAULT_OVERDUE_CONFIGURATION.tiers.map((tier) => ({ ...tier })),
    };
    const saved = await ctx.overduePolicy.saveOverdueSettingsSection(desired, staffId);
    policy = saved.value;
  }

  const feeSection = await ctx.settings.getSection('platform-fee-policy');
  if (!feeSection.updatedAt) {
    await ctx.settings.saveSection('platform-fee-policy', DEFAULT_PLATFORM_FEE_POLICY as any, staffId);
  }
  const fee = await ctx.feePolicy.quote(10_000_000);
  if (fee.platformFee <= 0 || fee.netDisbursementAmount !== 10_000_000 - fee.platformFee) {
    throw new Error('Persisted platform-fee policy did not produce a positive fee/net disbursement');
  }
  console.log(`[PASS] Admin overdue policy revision=${policy.revision} penaltyStartAfterDays=${policy.penaltyStartAfterDays} defaultAfterDays=${policy.defaultAfterDays}`);
  console.log(`[PASS] Admin platform fee policy quote(10M)=${fee.platformFee} VND net=${fee.netDisbursementAmount} VND`);
  return policy;
}

function isDemoLoan(item: any): boolean {
  return (
    (typeof item?.demoCase === 'string' && (Object.values(CASES).includes(item.demoCase) || LEGACY_DEMO_LABELS.includes(item.demoCase as any))) ||
    (typeof item?.referenceCode === 'string' && (item.referenceCode.startsWith('DEMO-') || /^LN-\d{6}-(ACTVEX|REPAYM|PAYOFF|OVRDUE|DEFAUL|EXPRFD|PLTFEE|FUNDNG)$/.test(item.referenceCode)))
  );
}

function demoLoanFilter(): Record<string, unknown> {
  return {
    $or: [
      { demoCase: { $in: [...Object.values(CASES), ...LEGACY_DEMO_LABELS] } },
      // Keep the legacy branch for the first seed version so the next rerun
      // cleans those records instead of leaving them beside the fixed set.
      { referenceCode: { $regex: '^(DEMO-|LN-\\d{6}-(ACTVEX|REPAYM|PAYOFF|OVRDUE|DEFAUL|EXPRFD|PLTFEE|FUNDNG)$)' } },
    ],
  };
}

function matchesDemoCase(item: any, caseKey: DemoCase): boolean {
  return item?.demoCase === CASES[caseKey] || item?.referenceCode === CASES[caseKey];
}

async function assertNoForeignBusinessData(ctx: Context): Promise<void> {
  const [loans, investments, movements] = await Promise.all([
    ctx.loans.find({}).select('referenceCode demoCase id').lean().exec(),
    ctx.investments.find({}).select('loanId id').lean().exec(),
    ctx.movements.find({}).select('loanId investmentId id').lean().exec(),
  ]);
  const foreignLoans = loans.filter((loan) => !isDemoLoan(loan));
  if (foreignLoans.length) throw new Error(`Refusing cleanup: ${foreignLoans.length} non-demo Mongo loan(s) exist`);
  const demoIds = new Set(loans.filter(isDemoLoan).map((loan) => String(loan.id)));
  const foreignInvestments = investments.filter((investment) => !demoIds.has(String(investment.loanId)));
  const foreignMovements = movements.filter((movement) => !demoIds.has(String(movement.loanId)));
  if (foreignInvestments.length || foreignMovements.length) {
    throw new Error(`Refusing cleanup: non-demo investments/movements exist (investments=${foreignInvestments.length}, movements=${foreignMovements.length})`);
  }
}

async function reverseDemoMovements(ctx: Context, loanIds: string[], preserveLoanIds = new Set<string>()): Promise<void> {
  // Undo the latest movement first so dependent balances are unwound in the
  // reverse of their original funding/disbursement order.
  const movements = await ctx.movements
    .find({ loanId: { $in: loanIds }, status: 'COMPLETED' })
    .sort({ createdAt: -1, _id: -1 })
    .lean()
    .exec();
  for (const movement of movements) {
    if (preserveLoanIds.has(String(movement.loanId))) continue;
    if (String(movement.idempotencyKey ?? '').startsWith('demo:reversal:')) continue;
    if (!movement.fromSavingsAccountId || !movement.toSavingsAccountId) continue;
    // The original movement document is recreated on every seed run, while its
    // idempotency key is deterministic. Reversal keys must therefore be based
    // on that stable key; otherwise every rerun would refund the same provider
    // transfer again when Mongo receives a fresh movement id.
    const originalProviderReference = movement.providerExternalReference
      ?? `p2p-financial-movement:${movement.idempotencyKey}`;
    const key = `demo:reversal:${hash(originalProviderReference)}`;
    await ctx.financial.createPending({
      amount: number(movement.amount),
      currency: movement.currency ?? CURRENCY,
      fromSavingsAccountId: movement.toSavingsAccountId,
      fromUserId: movement.toUserId ?? null,
      idempotencyKey: key,
      loanId: String(movement.loanId),
      toSavingsAccountId: movement.fromSavingsAccountId,
      toUserId: movement.fromUserId ?? null,
      type: 'INVESTMENT_REFUND',
    });
    await ctx.financial.execute(key);
  }
}

async function cleanupDemoData(ctx: Context): Promise<void> {
  await assertNoForeignBusinessData(ctx);
  const demoLoans = await ctx.loans.find(demoLoanFilter()).select('id referenceCode demoCase').lean().exec();
  const loanIds = demoLoans.map((loan) => String(loan.id));
  if (!loanIds.length) return;
  const preserveProviderLoanIds = new Set(
    demoLoans.filter((loan) => matchesDemoCase(loan, 'FUNDING_EXPIRED')).map((loan) => String(loan.id)),
  );
  const investmentIds = (await ctx.investments.find({ loanId: { $in: loanIds } }).select('id').lean().exec()).map((item) => String(item.id));
  console.log(`[CLEANUP] reversing ${loanIds.length} demo loan(s) and ${investmentIds.length} investment(s); preserving deterministic provider pair for ${preserveProviderLoanIds.size} funding-expired loan(s)`);
  await reverseDemoMovements(ctx, loanIds, preserveProviderLoanIds);
  const db = ctx.connection.db;
  if (!db) throw new Error('MongoDB database is unavailable');
  const byLoan = { loanId: { $in: loanIds } };
  const byInvestment = { investmentId: { $in: investmentIds } };
  for (const collection of ['investor_acceptances', 'refund_items', 'refund_batches', 'overdue_ledger', 'platform_fee_transactions', 'borrower_credit_exposures']) {
    if (collection === 'borrower_credit_exposures') {
      await db.collection(collection).updateMany({}, { $pull: { reservations: { loanId: { $in: loanIds } } } } as any);
    } else {
      await db.collection(collection).deleteMany({ $or: [byLoan, byInvestment] });
    }
  }
  await db.collection('financial_movements').deleteMany({ $or: [byLoan, byInvestment, { idempotencyKey: { $regex: '^demo:reversal:' } }] });
  await db.collection('investments').deleteMany(byLoan);
  await db.collection('contracts').deleteMany(byLoan);
  await db.collection('payments').deleteMany(byLoan);
  await db.collection('loans').deleteMany({ id: { $in: loanIds } });
  await db.collection('audit_logs').deleteMany({ $or: [{ targetId: { $in: [...loanIds, ...investmentIds] } }, { 'metadata.loanId': { $in: loanIds } }] });
  await db.collection('notifications').deleteMany({ $or: [{ 'metadata.loanId': { $in: loanIds } }, { 'metadata.investmentId': { $in: investmentIds } }] });
}

async function rawFineractRequest(ctx: Context, path: string, init: RequestInit = {}): Promise<any> {
  const base = String(process.env.FINERACT_BASE_URL).replace(/\/$/, '');
  const tenant = process.env.FINERACT_TENANT_ID ?? 'default';
  const mode = ctx.config.get<string>('integrations.fineractAuthMode', 'basic');
  if (mode !== 'basic') throw new Error('Cannot create demo Fineract charge with non-basic auth; configure the charge first');
  const credentials = Buffer.from(`${process.env.FINERACT_USERNAME}:${process.env.FINERACT_PASSWORD}`).toString('base64');
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Basic ${credentials}`);
  headers.set('Content-Type', 'application/json');
  headers.set('Fineract-Platform-TenantId', tenant);
  const url = `${base}${path}${path.includes('?') ? '&' : '?'}tenantIdentifier=${encodeURIComponent(tenant)}`;
  const response = await fetch(url, { ...init, headers });
  const text = await response.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!response.ok) throw new Error(`Fineract ${init.method ?? 'GET'} ${path} failed (${response.status})`);
  return body;
}

async function ensureCharge(ctx: Context, input: { name: string; penalty: boolean; amount: number; chargeTimeType: number; chargeCalculationType: number }): Promise<string | null> {
  const existing = (await ctx.fineract.listCharges()).find((charge) => charge.name === input.name);
  if (existing) return String(existing.id);
  let template: any;
  try {
    template = await rawFineractRequest(ctx, '/charges/template');
  } catch (error) {
    console.warn(`[WARN] Fineract charge ${input.name} is not writable; keeping provider charge unposted (${error instanceof Error ? error.message : String(error)})`);
    return null;
  }
  const payload = {
    name: input.name,
    currencyCode: CURRENCY,
    amount: input.amount,
    active: true,
    penalty: input.penalty,
    chargeAppliesTo: 1,
    chargeTimeType: input.chargeTimeType,
    chargeCalculationType: input.chargeCalculationType,
    chargePaymentMode: 0,
    locale: 'en',
  };
  void template;
  let created: any;
  try {
    created = await rawFineractRequest(ctx, '/charges', { method: 'POST', body: JSON.stringify(payload) });
  } catch (error) {
    console.warn(`[WARN] Fineract charge ${input.name} is not writable; keeping provider charge unposted (${error instanceof Error ? error.message : String(error)})`);
    return null;
  }
  const id = String(created?.resourceId ?? created?.chargeId ?? '');
  if (!id) throw new Error(`Fineract did not return a resourceId for ${input.name}`);
  console.log(`[FINERACT] created charge ${input.name} id=${id}`);
  return id;
}

async function ensureDemoCharges(ctx: Context): Promise<{ overdueChargeId: string | null; platformChargeId: string | null }> {
  // A Fineract role may be able to apply a configured charge but receive an
  // empty /charges list due to office scoping. Never replace a valid env ID
  // with null in that situation; the reconciliation service validates the
  // actual loan-charge response when it posts.
  const configuredPlatform = String(process.env.FINERACT_PLATFORM_FEE_CHARGE_ID ?? '').trim();
  const configuredOverdue = String(process.env.FINERACT_OVERDUE_CHARGE_ID ?? '').trim();
  const platformChargeId = configuredPlatform || await ensureCharge(ctx, {
    name: 'P2P Platform Service Fee', penalty: false, amount: 1, chargeTimeType: 1, chargeCalculationType: 2,
  });
  const overdueChargeId = configuredOverdue || await ensureCharge(ctx, {
    // Manually posted reconciliation charges must use a specified due date.
    // Fineract rejects chargeTimeType=overdueInstallment for POST /loans/:id/charges.
    name: 'P2P Demo Overdue Penalty Manual', penalty: true, amount: 1, chargeTimeType: 2, chargeCalculationType: 1,
  });
  ctx.config.set('integrations.fineractOverdueChargeId', overdueChargeId);
  ctx.config.set('integrations.fineractPlatformFeeChargeId', platformChargeId);
  if (overdueChargeId) persistEnvValue('FINERACT_OVERDUE_CHARGE_ID', overdueChargeId);
  if (platformChargeId) persistEnvValue('FINERACT_PLATFORM_FEE_CHARGE_ID', platformChargeId);
  return { overdueChargeId, platformChargeId };
}

function schedulePreview(core: any, platformFee: any, loanId: string): any {
  const periods = (core?.repaymentSchedule?.periods ?? [])
    .filter((period: any) => Number(period.period) > 0)
    .sort((a: any, b: any) => Number(a.period) - Number(b.period));
  if (!periods.length) throw new Error(`Fineract loan ${loanId} has no repayment schedule`);
  const installments = periods.map((period: any) => {
    const principal = number(period.principalDue);
    const interest = number(period.interestDue);
    const total = Math.max(principal + interest + number(period.feeChargesDue) + number(period.penaltyChargesDue), number(period.totalDueForPeriod));
    const dueDate = coreDate(period.dueDate);
    if (!dueDate) throw new Error(`Fineract loan ${loanId} has an invalid due date`);
    return { installmentNumber: Number(period.period), dueDate: dueDate.toISOString(), principal, interest, total };
  });
  const totalInterest = installments.reduce((sum: number, item: any) => sum + item.interest, 0);
  const totalRepayment = installments.reduce((sum: number, item: any) => sum + item.total, 0);
  const principal = installments.reduce((sum: number, item: any) => sum + item.principal, 0);
  const disbursementDate = coreDate(core?.timeline?.actualDisbursementDate)?.toISOString() ?? null;
  return {
    fingerprint: hash({ loanId, installments }),
    totalPrincipal: principal,
    totalInterest,
    platformFee: platformFee.platformFee,
    grossPrincipal: principal,
    netDisbursementAmount: principal - platformFee.platformFee,
    totalFees: 0,
    totalCost: totalInterest + platformFee.platformFee,
    expectedTotalRepayment: totalRepayment,
    totalRepayment,
    numberOfRepayments: installments.length,
    repaymentEvery: Number(core?.repaymentEvery ?? 1),
    repaymentFrequencyType: String(core?.repaymentFrequencyType?.code ?? 'repaymentFrequency.periodFrequencyType.months').toLowerCase().includes('month')
      ? 'MONTHS'
      : String(core?.repaymentFrequencyType?.code ?? ''),
    disbursementDate,
    firstDueDate: installments[0]?.dueDate ?? null,
    installments,
  };
}

async function ensureProviderLoan(ctx: Context, input: {
  loanId: string;
  amount: number;
  disbursementDate: Date;
  clientId: number;
  product: any;
  loanTermFrequency?: number;
  loanTermFrequencyType?: number;
  numberOfRepayments?: number;
  repaymentEvery?: number;
  repaymentFrequencyType?: number;
}): Promise<any> {
  const product = input.product;
  const expectedRepaymentEvery = Number(product?.repaymentEvery ?? 0);
  const expectedRepaymentFrequencyType = Number(product?.repaymentFrequencyType?.id ?? NaN);
  const repaymentEvery = Number(input.repaymentEvery ?? expectedRepaymentEvery);
  const repaymentFrequencyType = Number(input.repaymentFrequencyType ?? expectedRepaymentFrequencyType);
  const numberOfRepayments = Number(input.numberOfRepayments ?? product?.numberOfRepayments ?? PRODUCT_REPAYMENTS);
  const loanTermFrequency = Number(input.loanTermFrequency ?? PRODUCT_TERM_MONTHS);
  const loanTermFrequencyType = Number(input.loanTermFrequencyType ?? 2);
  if (expectedRepaymentFrequencyType !== 2 || expectedRepaymentEvery !== 1) {
    throw new Error(
      `Demo seed requires the active Fineract product to be MONTHLY (every=1, frequencyType=2); ` +
      `received every=${expectedRepaymentEvery}, frequencyType=${expectedRepaymentFrequencyType}`,
    );
  }
  if (
    repaymentEvery !== expectedRepaymentEvery ||
    repaymentFrequencyType !== expectedRepaymentFrequencyType
  ) {
    throw new Error(
      `Demo seed cannot override product repayment frequency: expected every=${expectedRepaymentEvery}/frequencyType=${expectedRepaymentFrequencyType}, ` +
      `received every=${repaymentEvery}/frequencyType=${repaymentFrequencyType}`,
    );
  }
  if (numberOfRepayments !== Number(product?.numberOfRepayments ?? PRODUCT_REPAYMENTS) || loanTermFrequencyType !== 2 || loanTermFrequency !== PRODUCT_TERM_MONTHS) {
    throw new Error(
      `Demo seed must use the product monthly term: term=${PRODUCT_TERM_MONTHS}/months, repayments=${Number(product?.numberOfRepayments ?? PRODUCT_REPAYMENTS)}`,
    );
  }
  const definitionFingerprint = hash({
    version: DEMO_PROVIDER_SEED_VERSION,
    loanId: input.loanId,
    amount: input.amount,
    disbursementDate: formatFineractDate(input.disbursementDate),
    loanTermFrequency,
    loanTermFrequencyType,
    numberOfRepayments,
    repaymentEvery,
    repaymentFrequencyType,
  }).slice(0, 20);
  const externalId = `p2p-demo-${DEMO_PROVIDER_SEED_VERSION}-${input.loanId}-${definitionFingerprint}`;
  let core = await ctx.fineract.findLoanByExternalId(externalId);
  if (!core) {
    const created = await ctx.fineract.createLoan({
      clientId: input.clientId,
      productId: product.id,
      principal: input.amount,
      loanTermFrequency,
      loanTermFrequencyType,
      loanType: 'individual',
      numberOfRepayments,
      repaymentEvery,
      repaymentFrequencyType,
      interestRatePerPeriod: PRODUCT_RATE,
      interestRateFrequencyType: product.interestRateFrequencyType.id,
      amortizationType: product.amortizationType.id,
      interestType: product.interestType.id,
      interestCalculationPeriodType: product.interestCalculationPeriodType?.id ?? 1,
      transactionProcessingStrategyCode: product.transactionProcessingStrategyCode ?? 'mifos-standard-strategy',
      expectedDisbursementDate: formatFineractDate(input.disbursementDate),
      submittedOnDate: formatFineractDate(input.disbursementDate),
      externalId,
      dateFormat: 'dd MMMM yyyy',
      locale: 'en',
    });
    core = { id: created.loanId || created.resourceId, accountNo: created.loanAccountNo, status: null } as any;
  }
  if (!core?.id) throw new Error(`Fineract did not resolve loan ${externalId}`);
  core = await ctx.fineract.getLoan(String((core as any).id));
  const periods = (core?.repaymentSchedule?.periods ?? [])
    .filter((period: any) => Number(period.period) > 0)
    .sort((a: any, b: any) => Number(a.period) - Number(b.period));
  const actualFrequencyType = Number((core as any)?.repaymentFrequencyType?.id ?? (core as any)?.repaymentFrequencyType ?? NaN);
  const actualRepaymentEvery = Number((core as any)?.repaymentEvery ?? NaN);
  const actualFirstDue = coreDate(periods[0]?.dueDate);
  const expectedFirstDue = addMonthsClamped(input.disbursementDate, 1);
  if (
    !['loanStatusType.submitted.and.pending.approval', 'loanStatusType.approved', 'loanStatusType.active', 'loanStatusType.overdue'].includes(String(core?.status?.code ?? '')) ||
    (Number.isFinite(actualFrequencyType) && actualFrequencyType !== repaymentFrequencyType) ||
    (Number.isFinite(actualRepaymentEvery) && actualRepaymentEvery !== repaymentEvery) ||
    periods.length !== numberOfRepayments ||
    !actualFirstDue || actualFirstDue.getTime() !== expectedFirstDue.getTime()
  ) {
    throw new Error(
      `Fineract demo loan ${externalId} is stale/incompatible with the current monthly seed definition; ` +
      `refusing to reuse provider state`,
    );
  }
  const code = String(core?.status?.code ?? '');
  if (code === 'loanStatusType.submitted.and.pending.approval') {
    await ctx.fineract.approveLoan(String((core as any).id), {
      approvedLoanAmount: input.amount,
      approvedOnDate: formatFineractDate(input.disbursementDate),
      expectedDisbursementDate: formatFineractDate(input.disbursementDate),
    });
    core = await ctx.fineract.getLoan(String((core as any).id));
  }
  const afterApproval = String(core?.status?.code ?? '');
  if (afterApproval === 'loanStatusType.approved') {
    await ctx.fineract.disburseLoan(String((core as any).id), {
      actualDisbursementDate: formatFineractDate(input.disbursementDate),
      transactionAmount: input.amount,
      externalId: `loan-disbursement:${DEMO_PROVIDER_SEED_VERSION}:${input.loanId}:${definitionFingerprint}`,
    });
    core = await ctx.fineract.getLoan(String((core as any).id));
  }
  if (!core || !['loanStatusType.active', 'loanStatusType.overdue'].includes(String(core.status?.code))) {
    throw new Error(`Fineract loan ${externalId} is not active/overdue after provisioning`);
  }
  return core;
}

async function upsertApplicationContract(ctx: Context, loan: any, preview: any, borrower: any, acceptedAt: Date): Promise<any> {
  const id = `contract_demo_application_${loan.id}`;
  const documentHash = hash({ id, loanId: loan.id, preview, acceptedAt: acceptedAt.toISOString() });
  return ctx.contracts.findOneAndUpdate(
    { id },
    { $set: {
      id, userId: borrower.id, loanId: loan.id, investmentId: null, type: 'LOAN', scope: 'APPLICATION', version: 1,
      termsSnapshot: preview, identitySnapshot: { userId: borrower.id, fullName: borrower.fullName }, status: 'ACTIVE', documentHash,
      materialHash: documentHash, documentObjectKey: `demo/${loan.id}/application.pdf`, documentMimeType: 'application/pdf', documentSizeBytes: 1,
      generatedAt: acceptedAt, signatureMethod: 'HANDWRITTEN', signatureObjectKey: `demo/${loan.id}/application-signature.png`, signatureHash: documentHash,
      signedContractVersion: 1, signedContractHash: documentHash, signedByUserId: borrower.id, signedAt: acceptedAt,
    } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true },
  ).exec();
}

async function upsertAcceptance(ctx: Context, loan: any, investment: any, offer: any, acceptedAt: Date): Promise<any> {
  const id = `accept_demo_${investment.id}`;
  const signatureHash = hash({ id, loanId: loan.id, investmentId: investment.id });
  const acceptanceHash = hash({ amount: investment.amount.toString(), investorId: investment.investorId, loanId: loan.id, loanOfferHash: offer.documentHash, loanOfferId: offer.id, loanOfferVersion: offer.version, investmentId: investment.id, acceptedAt: acceptedAt.toISOString(), signatureHash });
  return ctx.acceptances.findOneAndUpdate(
    { investmentId: investment.id },
    { $set: {
      id, investmentId: investment.id, investorId: investment.investorId, loanId: loan.id, amount: investment.amount,
      loanOfferId: offer.id, loanOfferVersion: offer.version, loanOfferHash: offer.documentHash, acceptedAt,
      verificationMethod: 'SMART_OTP', verificationReference: `smart-otp:demo-${investment.id}`, signatureMethod: 'HANDWRITTEN',
      signatureHash, signatureObjectKey: `demo/${investment.id}/signature.png`, signedAt: acceptedAt, acceptanceHash,
    } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true },
  ).exec();
}

async function upsertFundedContract(ctx: Context, loan: any, investment: any, acceptance: any, offer: any, borrower: any, preview: any, signedAt: Date): Promise<any> {
  const id = `contract_demo_funded_${loan.id}`;
  const documentHash = hash({ id, loanId: loan.id, preview, acceptanceId: acceptance.id });
  const snapshot = [{ acceptanceId: acceptance.id, investmentId: investment.id, investorId: investment.investorId, displayName: 'Demo Investor', amount: number(investment.amount), currency: CURRENCY, acceptedAt: acceptance.acceptedAt, verificationMethod: 'SMART_OTP', verificationReference: acceptance.verificationReference, signatureMethod: 'HANDWRITTEN', signatureHash: acceptance.signatureHash, signatureObjectKey: acceptance.signatureObjectKey }];
  return ctx.contracts.findOneAndUpdate(
    { id },
    { $set: {
      id, userId: borrower.id, loanId: loan.id, investmentId: null, type: 'LOAN', scope: 'FUNDED', version: 1, termsSnapshot: preview,
      identitySnapshot: { userId: borrower.id, fullName: borrower.fullName }, status: 'ACTIVE', documentHash, materialHash: documentHash,
      documentObjectKey: `demo/${loan.id}/funded.pdf`, documentMimeType: 'application/pdf', documentSizeBytes: 1, generatedAt: signedAt,
      signatureMethod: 'HANDWRITTEN', signatureObjectKey: offer.signatureObjectKey, signatureHash: offer.signatureHash,
      signedContractVersion: 1, signedContractHash: documentHash, signedByUserId: borrower.id, signedAt,
      borrowerAcceptance: { signatureId: offer.id, sourceDocumentId: offer.id, sourceDocumentVersion: offer.version, sourceDocumentHash: offer.documentHash, signedAt: offer.signedAt, verificationMethod: 'ELECTRONIC_CONFIRMATION', verificationReference: offer.id, signatureMethod: 'HANDWRITTEN', signatureHash: offer.signatureHash, signatureObjectKey: offer.signatureObjectKey },
      investorAcceptanceIds: [acceptance.id], investorAcceptancesSnapshot: snapshot, finalizedAt: signedAt,
    } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true },
  ).exec();
}

async function ensureFundingMovement(ctx: Context, loanId: string, investmentId: string, investorId: string, investorAccount: any, amount: number): Promise<any> {
  const key = `DEMO:${loanId}:FUNDING:${investmentId}`;
  const stableProviderTransfer = loanId === LOAN_IDS.FUNDING_EXPIRED;
  await ctx.financial.createPending({ amount, currency: CURRENCY, fromSavingsAccountId: String(investorAccount.id), fromUserId: investorId, idempotencyKey: key, investmentId, loanId, providerExternalReference: stableProviderTransfer ? undefined : providerReference(ctx, key), toSavingsAccountId: ctx.fineract.getSettlementSavingsAccountId(), type: 'INVESTMENT_FUNDING' });
  const result = await ctx.financial.execute(key);
  if (!result.completed) throw new Error(`Funding movement did not complete for ${loanId}`);
  return result.movement;
}

async function ensureInvestment(ctx: Context, input: { loan: any; investor: any; investorAccount: any; amount: number; status: 'CONFIRMED' | 'ACTIVE'; accepted: boolean; acceptedAt?: Date | null }): Promise<any> {
  const investmentId = `investment_demo_${input.loan.id}`;
  const acceptedAt = input.accepted ? input.acceptedAt ?? dateOnly(DEMO_REFERENCE_DATE) : null;
  const investment = await ctx.investments.findOneAndUpdate(
    { id: investmentId },
    { $set: {
      id: investmentId, referenceCode: `DEMO-INV-${input.loan.referenceCode}`, investorId: input.investor.id, loanId: input.loan.id, borrowerId: input.loan.borrowerId,
      sourceSavingsAccountId: String(input.investorAccount.id), fundingIdempotencyKey: `DEMO:${input.loan.id}:FUNDING:${investmentId}`, fundingPath: 'CUSTODY', fundingMovementId: null,
      refundMovementId: null, refundedAmount: decimal(0), refundedAt: null, refundBatchId: null, refundReason: null, origin: 'MANUAL', authorizationMethod: 'SMART_OTP', amount: decimal(input.amount),
      principalReturned: decimal(0), interestReceived: decimal(0), totalReceived: decimal(0), status: input.status, acceptedAt,
      signedAt: acceptedAt, contractStatus: 'ACTIVE', investorAcceptanceId: input.accepted ? `accept_demo_${investmentId}` : null,
    } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true },
  ).exec();
  if (!investment) throw new Error(`Unable to create investment ${investmentId}`);
  const movement = await ensureFundingMovement(ctx, input.loan.id, investment.id, input.investor.id, input.investorAccount, input.amount);
  await ctx.investments.updateOne({ id: investment.id }, { $set: { fundingMovementId: movement.id } }).exec();
  return ctx.investments.findOne({ id: investment.id }).exec();
}

async function makeLoanDocument(ctx: Context, input: { caseKey: DemoCase; borrower: any; borrowerAccount: any; core: any; preview: any; amount: number; disbursementDate: Date; journey: DemoJourney; platformFee: any; status: 'FUNDED' | 'ACTIVE' | 'FUNDING'; fundedAmount: number; fundingExpiresAt?: Date; policy?: OverdueConfiguration }): Promise<any> {
  const id = LOAN_IDS[input.caseKey];
  const demoCase = CASES[input.caseKey];
  const referenceCode = demoLoanReferenceCode(input.caseKey);
  const offerAt = input.journey.submittedAt;
  const actual = input.core ? coreDate(input.core.timeline?.actualDisbursementDate) ?? input.disbursementDate : null;
  const loan = await ctx.loans.findOneAndUpdate(
    { id },
    { $set: {
      id, referenceCode, demoCase, borrowerId: input.borrower.id, amount: decimal(input.amount), fundedAmount: decimal(input.fundedAmount), reservedFundingAmount: decimal(0), outstandingPrincipal: decimal(input.amount),
      annualInterestRate: decimal(PRODUCT_RATE * 12, 4), termMonths: Number(input.core?.termFrequency ?? PRODUCT_TERM_MONTHS), repaymentType: 'INSTALLMENT', loanProductId: PRODUCT_ID,
      expectedDisbursementDate: input.disbursementDate, actualDisbursementDate: actual, receivingAccountId: String(input.borrowerAccount.id), purpose: demoCase, loanIntent: 'PERSONAL', status: input.status,
      submittedAt: input.journey.submittedAt, termsSnapshottedAt: offerAt, applicationSignatureStatus: 'SIGNED', signedApplicationContractHash: null, applicationContractSignedAt: offerAt,
      approvedAt: input.journey.approvedAt, approvedBy: 'DEMO-SEED', decisionMode: 'AUTO', decisionOutcome: 'APPROVED', decisionSource: 'SYSTEM_POLICY', decisionReasons: ['DEMO_SEED'], decisionPolicyVersion: 'demo-seed', decisionEvaluatedAt: input.journey.assessedAt, decisionDecidedAt: input.journey.approvedAt, requiresHumanDecision: false,
      acceptedInterestRatePerPeriod: decimal(PRODUCT_RATE), acceptedPlatformFee: decimal(input.platformFee.platformFee), platformFeePolicyVersion: input.platformFee.policyVersion, platformFeeTierId: input.platformFee.tierId, platformFeePercentage: decimal(input.platformFee.percentageRate, 8), platformFeeFixedAmount: decimal(input.platformFee.fixedAmount), platformFeeMin: input.platformFee.minFee == null ? null : decimal(input.platformFee.minFee), platformFeeMax: input.platformFee.maxFee == null ? null : decimal(input.platformFee.maxFee), grossPrincipal: decimal(input.amount), netDisbursementAmount: decimal(input.amount - input.platformFee.platformFee),
      productInterestRateFrequencyType: input.core?.interestRateFrequencyType?.code ?? 'interestRateFrequency.periodFrequencyType.months', productAmortizationType: input.core?.amortizationType?.code ?? 'amortizationType.equal.principal', productInterestType: 'interestType.declining.balance', productRepaymentEvery: Number(input.core?.repaymentEvery ?? 1), productRepaymentFrequencyType: input.core?.repaymentFrequencyType?.code ?? 'repaymentFrequency.periodFrequencyType.months', expectedNumberOfRepayments: Number(input.preview?.numberOfRepayments ?? PRODUCT_REPAYMENTS), currency: CURRENCY,
      aiRiskScore: 0.05, aiProbabilityOfDefault: 0.05, aiRiskLevel: 'LOW', aiRecommendation: 'APPROVE', aiModelVersion: 'demo-seed', aiScoredAt: input.journey.assessedAt, aiScoringStatus: 'COMPLETED',
      acceptedRepaymentPreview: input.preview, fineractLoanId: input.core ? String(input.core.id) : null, fineractLoanAccountNo: input.core?.accountNo ?? null, fineractProvisioningStatus: input.core ? 'PROVISIONED' : null, fineractProvisionedAt: input.core ? input.disbursementDate : null,
      fineractDisbursementStatus: input.core ? 'DISBURSED' : null, fineractPayoutStatus: input.core && input.status !== 'FUNDING' ? 'COMPLETED' : null, disbursementDecisionMode: input.core ? 'AUTO' : null, disbursementApprovalStatus: input.core ? 'AUTO_APPROVED' : null, disbursementStatus: input.core && input.status !== 'FUNDING' ? 'COMPLETED' : null, disbursementApprovedBy: input.core ? 'DEMO-SEED' : null, disbursementApprovedAt: input.core ? input.journey.approvedAt : null, disbursedAt: actual,
      fundedAt: input.journey.fundedAt, activatedAt: null, fundedOrchestrationStatus: input.core ? 'COMPLETED' : null, fundedOrchestrationStep: input.core ? 'FUNDED' : null, settledAt: null,
      fundingStartedAt: input.journey.fundingStartedAt, fundingExpiresAt: input.fundingExpiresAt ?? null, fundingDurationDays: 30, cancellationReason: null, cancelledAt: null, cancelledBy: null, cancellationNote: null, refundBatchId: null, refundStartedAt: null,
      overduePolicySnapshot: input.policy ?? null, penaltyRuleVersion: input.policy?.tierRuleVersion ?? null, legalPolicyVersion: input.policy?.legalPolicyVersion ?? null, creditPenaltyRuleVersion: input.policy?.tierRuleVersion ?? null, overdueAccrualEffectiveAt: input.policy ? input.disbursementDate : null,
    } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true },
  ).exec();
  if (!loan) throw new Error(`Unable to create demo loan ${demoCase}`);
  const offer = await upsertApplicationContract(ctx, loan, input.preview, input.borrower, offerAt);
  await ctx.loans.updateOne({ id }, { $set: { currentApplicationContractId: offer.id, currentApplicationContractVersion: offer.version, signedApplicationContractHash: offer.documentHash } }).exec();
  return ctx.loans.findOne({ id }).exec();
}

async function payoutAndActivate(ctx: Context, loan: any, borrower: any, borrowerAccount: any, feeCase: boolean): Promise<any> {
  if (feeCase) {
    await ctx.feeSettlement.settle(loan, String(borrowerAccount.id), `p2p-demo:${ctx.demoRunId}:${loan.id}`);
  } else {
    const key = `DEMO:${loan.id}:BORROWER-DISBURSEMENT`;
    await ctx.financial.createPending({ amount: number(loan.amount), currency: CURRENCY, fromSavingsAccountId: ctx.fineract.getSettlementSavingsAccountId(), idempotencyKey: key, loanId: loan.id, providerExternalReference: providerReference(ctx, key), toSavingsAccountId: String(borrowerAccount.id), toUserId: borrower.id, type: 'BORROWER_DISBURSEMENT' });
    const transfer = await ctx.financial.execute(key);
    if (!transfer.completed) throw new Error(`Borrower payout did not complete for ${loan.referenceCode}`);
  }
  await ctx.loans.updateOne({ id: loan.id }, { $set: { status: 'ACTIVE', fineractPayoutStatus: 'COMPLETED', disbursementStatus: 'COMPLETED', fundedOrchestrationStatus: 'COMPLETED', fundedOrchestrationStep: 'ACTIVE', activatedAt: loan.actualDisbursementDate ?? null, settledAt: null } }).exec();
  return ctx.loans.findOne({ id: loan.id }).exec();
}

async function createActiveCase(ctx: Context, baseline: Baseline, product: any, policy: OverdueConfiguration, caseKey: Exclude<DemoCase, 'FUNDING' | 'FUNDING_EXPIRED'>, options: {
  clientId: string;
  disbursementDate: string;
  fee: boolean;
  providerPenaltyAvailable?: boolean;
  loanTermFrequency?: number;
  loanTermFrequencyType?: number;
  numberOfRepayments?: number;
  repaymentEvery?: number;
  repaymentFrequencyType?: number;
}): Promise<any> {
  const amount = 10_000_000;
  const disbursementDate = dateOnly(options.disbursementDate);
  const journey = demoJourney(caseKey, disbursementDate);
  const core = await ensureProviderLoan(ctx, {
    loanId: LOAN_IDS[caseKey],
    amount,
    disbursementDate,
    clientId: Number(options.clientId),
    product,
    loanTermFrequency: options.loanTermFrequency,
    loanTermFrequencyType: options.loanTermFrequencyType,
    numberOfRepayments: options.numberOfRepayments,
    repaymentEvery: options.repaymentEvery,
    repaymentFrequencyType: options.repaymentFrequencyType,
  });
  const feeQuote = options.fee ? await ctx.feePolicy.quote(amount) : { policyVersion: null, tierId: null, percentageRate: 0, fixedAmount: 0, minFee: null, maxFee: null, platformFee: 0, grossPrincipal: amount, netDisbursementAmount: amount };
  const preview = schedulePreview(core, feeQuote, LOAN_IDS[caseKey]);
  const loan = await makeLoanDocument(ctx, { caseKey, borrower: baseline.borrower, borrowerAccount: baseline.borrowerAccount, core, preview, amount, disbursementDate, journey, platformFee: feeQuote, status: 'FUNDED', fundedAmount: amount, policy });
  const investment = await ensureInvestment(ctx, { loan, investor: baseline.investor, investorAccount: baseline.investorAccount, amount, status: 'CONFIRMED', accepted: true, acceptedAt: journey.fundedAt });
  const offer = await ctx.contracts.findOne({ id: loan.currentApplicationContractId }).exec();
  if (!offer) throw new Error(`Application offer missing for ${loan.referenceCode}`);
  const acceptance = await upsertAcceptance(ctx, loan, investment, offer, journey.fundedAt ?? journey.fundingStartedAt);
  await ctx.investments.updateOne({ id: investment.id }, { $set: { investorAcceptanceId: acceptance.id, acceptedAt: acceptance.acceptedAt, signedAt: acceptance.acceptedAt, loanOfferId: offer.id, loanOfferVersion: offer.version, loanOfferHash: offer.documentHash } }).exec();
  await upsertFundedContract(ctx, loan, investment, acceptance, offer, baseline.borrower, preview, journey.fundedAt ?? journey.fundingStartedAt);
  const activated = await payoutAndActivate(ctx, await ctx.loans.findOne({ id: loan.id }).exec(), baseline.borrower, baseline.borrowerAccount, options.fee);
  await ctx.investments.updateOne({ id: investment.id }, { $set: { status: 'ACTIVE' } }).exec();
  if (caseKey === 'OVERDUE' || caseKey === 'REPAYMENT' || caseKey === 'PRE_DEFAULT' || caseKey === 'DEFAULTED') {
    // Exercise the same servicing transition as production. In particular,
    // syncLoanServicing freezes DPD 1..90 before it persists DEFAULTED at DPD
    // 91; the seed must not manufacture a snapshot from the post-default
    // projection.
    await ctx.loanService.syncLoanServicing(loan.id, { recalculateDebt: false });
    const refreshed = await ctx.loans.findOne({ id: loan.id }).exec();
    const refreshedCore = await ctx.fineract.getLoan(String(refreshed?.fineractLoanId ?? core.id));
    const projection = await ctx.overdue.project(
      refreshed as any,
      refreshedCore as any,
      dateOnly(DEMO_REFERENCE_DATE),
    );
    const defaulted = projection.repaymentStatus === 'DEFAULTED';
    if (defaulted && !refreshed?.defaultDebtSnapshot) {
      throw new Error(`${CASES[caseKey]} default snapshot was not captured by production servicing`);
    }
    if (defaulted) {
      const frozen = await ctx.overdue.project(
        refreshed as any,
        refreshedCore as any,
        dateOnly(DEMO_REFERENCE_DATE),
      );
      if (number(frozen.remainingOverdueCharges) !== number(projection.remainingOverdueCharges)) {
        throw new Error(`${CASES[caseKey]} penalty changed on same-day post-default rerun`);
      }
    }
  }
  return ctx.loans.findOne({ id: activated.id }).exec();
}

async function createFundingCase(ctx: Context, baseline: Baseline, _product: any, policy: OverdueConfiguration, expired: boolean): Promise<any> {
  const caseKey: DemoCase = expired ? 'FUNDING_EXPIRED' : 'FUNDING';
  const start = expired ? dateOnly('2026-08-01') : dateOnly('2026-09-20');
  const expires = expired ? dateOnly('2026-08-31') : dateOnly('2026-10-20');
  const amount = 10_000_000;
  const funded = expired ? 6_000_000 : 5_000_000;
  const journey = demoJourney(caseKey, start, start);
  const feeQuote = { policyVersion: null, tierId: null, percentageRate: 0, fixedAmount: 0, minFee: null, maxFee: null, platformFee: 0, grossPrincipal: amount, netDisbursementAmount: amount };
  const preview = { fingerprint: hash({ caseKey, amount }), totalPrincipal: amount, totalInterest: 0, platformFee: 0, grossPrincipal: amount, netDisbursementAmount: amount, totalFees: 0, totalCost: 0, expectedTotalRepayment: amount, totalRepayment: amount, numberOfRepayments: 0, installments: [] };
  const loan = await makeLoanDocument(ctx, { caseKey, borrower: baseline.borrower, borrowerAccount: baseline.borrowerAccount, core: null, preview, amount, disbursementDate: start, journey, platformFee: feeQuote, status: 'FUNDING', fundedAmount: funded, fundingExpiresAt: expires, policy });
  const investment = await ensureInvestment(ctx, { loan, investor: baseline.investor, investorAccount: baseline.investorAccount, amount: funded, status: 'CONFIRMED', accepted: true, acceptedAt: journey.fundingStartedAt });
  await ctx.exposures.updateOne({ borrowerId: baseline.borrower.id }, { $setOnInsert: { borrowerId: baseline.borrower.id }, $addToSet: { reservations: { loanId: loan.id, principal: amount } } }, { upsert: true }).exec();
  if (expired) {
    await ctx.funding.expireDueLoans(dateOnly(DEMO_REFERENCE_DATE));
    await ctx.funding.expireDueLoans(dateOnly(DEMO_REFERENCE_DATE));
    const finalLoan = await ctx.loans.findOne({ id: loan.id }).lean().exec();
    const finalInvestment = await ctx.investments.findOne({ id: investment.id }).lean().exec();
    if (finalLoan?.status !== 'STOPPED' || finalLoan.cancellationReason !== 'FUNDING_EXPIRED' || finalInvestment?.status !== 'CANCELLED' || finalInvestment?.refundState !== 'REFUNDED') {
      throw new Error('DEMO-FUNDING-EXPIRED did not complete through FundingLifecycleService');
    }
    return finalLoan;
  }
  return ctx.loans.findOne({ id: loan.id }).exec();
}

async function verifyDates(ctx: Context, caseKeys: DemoCase[]): Promise<void> {
  for (const caseKey of caseKeys) {
    const loan = await ctx.loans.findOne({ id: LOAN_IDS[caseKey] }).exec();
    if (!loan?.fineractLoanId) throw new Error(`${CASES[caseKey]} is missing fineractLoanId`);
    const core = await ctx.fineract.getLoan(String(loan.fineractLoanId));
    const providerDue = coreDate(core?.repaymentSchedule?.periods?.find((period: any) => Number(period.period) === 1)?.dueDate)?.toISOString();
    const mongoDue = (loan.acceptedRepaymentPreview as any)?.installments?.[0]?.dueDate;
    if (!providerDue || !mongoDue || new Date(providerDue).getTime() !== new Date(mongoDue).getTime()) {
      throw new Error(`${CASES[caseKey]} due-date mismatch Mongo=${mongoDue ?? 'null'} Fineract=${providerDue ?? 'null'}`);
    }
    const backendSchedule = await ctx.loanService.getOfficialRepaymentSchedule(loan.id, loan.borrowerId);
    const backendDue = (backendSchedule as any).installments?.[0]?.dueDate;
    if (!backendDue || new Date(backendDue).getTime() !== new Date(providerDue).getTime()) {
      throw new Error(`${CASES[caseKey]} backend repayment API due-date mismatch`);
    }
    // The mobile Home projection reads the first normalized preview
    // installment after the corresponding UI fix; expectedDisbursementDate
    // remains the payout date and must not be used as a due date.
    const homeProjection = (loan.acceptedRepaymentPreview as any)?.installments?.[0]?.dueDate;
    if (homeProjection !== providerDue) {
      console.error(`[FAIL] ${CASES[caseKey]} Home projection dueDate=${homeProjection}; official dueDate=${providerDue}`);
      throw new Error(`${CASES[caseKey]} Home due-date guard failed`);
    }
  }
}

async function verifyMonthlySchedules(ctx: Context, caseKeys: DemoCase[]): Promise<void> {
  for (const caseKey of caseKeys) {
    const loan = await ctx.loans.findOne({ id: LOAN_IDS[caseKey] }).exec();
    if (!loan?.fineractLoanId) throw new Error(`${CASES[caseKey]} is missing fineractLoanId`);
    const core = await ctx.fineract.getLoan(String(loan.fineractLoanId));
    const periods = (core?.repaymentSchedule?.periods ?? [])
      .filter((period: any) => Number(period.period) > 0)
      .sort((a: any, b: any) => Number(a.period) - Number(b.period));
    if (periods.length !== PRODUCT_REPAYMENTS) {
      throw new Error(`${CASES[caseKey]} has ${periods.length} installments; expected ${PRODUCT_REPAYMENTS}`);
    }
    for (let index = 1; index < periods.length; index += 1) {
      const previous = coreDate(periods[index - 1].dueDate);
      const current = coreDate(periods[index].dueDate);
      const previousLastDay = previous
        ? new Date(Date.UTC(previous.getUTCFullYear(), previous.getUTCMonth() + 1, 0)).getUTCDate()
        : null;
      const currentLastDay = current
        ? new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0)).getUTCDate()
        : null;
      const sameCalendarDay = Boolean(previous && current && current.getUTCDate() === previous.getUTCDate());
      const monthEndRollForward = Boolean(
        previous && current && previous.getUTCDate() === previousLastDay && current.getUTCDate() === currentLastDay,
      );
      if (!previous || !current || (!sameCalendarDay && !monthEndRollForward)) {
        throw new Error(`${CASES[caseKey]} schedule is not monthly at period ${index + 1}`);
      }
      const monthDistance = (current.getUTCFullYear() - previous.getUTCFullYear()) * 12 +
        current.getUTCMonth() - previous.getUTCMonth();
      if (monthDistance !== 1) {
        throw new Error(`${CASES[caseKey]} schedule has ${monthDistance}-month gap at period ${index + 1}`);
      }
    }
  }
  console.log(`[PASS] monthly repayment schedules for ${caseKeys.length} demo loan(s)`);
}

function asDate(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function verifyJourneyOrder(label: string, loan: any): void {
  const firstRepaymentDate = asDate((loan.acceptedRepaymentPreview as any)?.installments?.[0]?.dueDate);
  const ordered: Array<[string, Date | null]> = [
    ['submittedAt', asDate(loan.submittedAt)],
    ['assessedAt', asDate(loan.aiScoredAt)],
    ['fundingStartedAt', asDate(loan.fundingStartedAt)],
    ['fundedAt', asDate(loan.fundedAt)],
    ['disbursedAt', asDate(loan.disbursedAt ?? loan.actualDisbursementDate)],
    ['activatedAt', asDate(loan.activatedAt)],
    ['repaymentDate', firstRepaymentDate],
  ];
  const requiresFullJourney = ['ACTIVE', 'OVERDUE', 'COMPLETED'].includes(String(loan.status));
  if (requiresFullJourney && ordered.some(([, value]) => !value)) {
    const missing = ordered.filter(([, value]) => !value).map(([name]) => name).join(', ');
    throw new Error(`${label} journey is incomplete; missing ${missing}`);
  }
  let previous: [string, Date] | null = null;
  let encounteredGap = false;
  for (const [name, value] of ordered) {
    if (!value) {
      if (previous) encounteredGap = true;
      continue;
    }
    if (encounteredGap) {
      throw new Error(`${label} journey has ${name} after an earlier missing milestone`);
    }
    if (previous && value.getTime() < previous[1].getTime()) {
      throw new Error(`${label} journey order invalid: ${name}=${value.toISOString()} precedes ${previous[0]}=${previous[1].toISOString()}`);
    }
    previous = [name, value];
  }
}

async function verifyJourneyDates(ctx: Context): Promise<void> {
  const demoLoans = await ctx.loans.find(demoLoanFilter()).lean().exec();
  for (const loan of demoLoans) {
    verifyJourneyOrder(String(loan.demoCase ?? loan.referenceCode ?? loan.id), loan);
  }
  console.log(`[PASS] journey date order for ${demoLoans.length} demo loan(s)`);
}

/** Exercise the same service used by GET /api/v1/borrower/loans/:id. */
async function verifyBorrowerLoanDetails(ctx: Context, borrowerId: string): Promise<void> {
  const demoLoans = await ctx.loans.find(demoLoanFilter()).lean().exec();
  for (const loan of demoLoans) {
    if (!isEntityIdentifier(String(loan.id), 'loan', 'LN')) {
      throw new Error(`${loan.demoCase ?? loan.referenceCode ?? loan.id} has an invalid public loan ID: ${loan.id}`);
    }
    try {
      const detail = await ctx.loanService.getBorrowerLoanDetail(borrowerId, String(loan.id));
      if (!detail || String((detail as any).id) !== String(loan.id)) {
        throw new Error('detail response does not contain the requested loan');
      }
    } catch (error) {
      const label = loan.demoCase ?? loan.referenceCode ?? loan.id;
      throw new Error(`${label} detail failed for ${loan.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  console.log(`[PASS] borrower detail API data for ${demoLoans.length} demo loan(s)`);
}

async function verifyFinal(ctx: Context, baseline: Baseline): Promise<void> {
  const verificationAsOf = new Date();
  verificationAsOf.setUTCHours(0, 0, 0, 0);
  const verificationDate = formatFineractDate(verificationAsOf);
  const demoLoans = await ctx.loans.find(demoLoanFilter()).lean().exec();
  const demoIds = demoLoans.map((loan) => String(loan.id));
  const investments = await ctx.investments.find({ loanId: { $in: demoIds } }).lean().exec();
  const movements = await ctx.movements.find({ loanId: { $in: demoIds }, status: 'COMPLETED' }).lean().exec();
  const investorAccount = await ctx.fineract.getSavingsAccount(String(baseline.investorAccount.id));
  const borrowerAccount = await ctx.fineract.getSavingsAccount(String(baseline.borrowerAccount.id));
  const movementTotal = (type: string) => movements
    .filter((movement) => movement.type === type)
    .reduce((sum, movement) => sum + number(movement.amount), 0);
  const expectedInvestorBalance = BASELINE_INVESTOR_BALANCE - movementTotal('INVESTMENT_FUNDING') + movementTotal('INVESTMENT_REFUND');
  const expectedBorrowerBalance = BASELINE_BORROWER_BALANCE + movementTotal('BORROWER_DISBURSEMENT');
  if (!investorAccount || number(investorAccount.availableBalance) !== expectedInvestorBalance) throw new Error(`Unexpected final investor balance: actual=${investorAccount?.availableBalance} expected=${expectedInvestorBalance}`);
  if (!borrowerAccount || number(borrowerAccount.availableBalance) !== expectedBorrowerBalance) throw new Error(`Unexpected final borrower balance: actual=${borrowerAccount?.availableBalance} expected=${expectedBorrowerBalance}`);
  const expectedCaseKeys: DemoCase[] = [
    'FUNDING',
    'ACTIVE',
    'REPAYMENT',
    'PAYOFF',
    'OVERDUE',
    'PRE_DEFAULT',
    'DEFAULTED',
    'FUNDING_EXPIRED',
    'PLATFORM_FEE',
  ];
  for (const caseKey of expectedCaseKeys) {
    const label = CASES[caseKey];
    const matchingLoans = demoLoans.filter((loan) => matchesDemoCase(loan, caseKey));
    if (matchingLoans.length !== 1) {
      throw new Error(`${label} is not unique`);
    }
    if (investments.filter((investment) => investment.loanId === matchingLoans[0].id).length !== 1) {
      throw new Error(`${label} investment is not unique`);
    }
  }
  if (demoLoans.filter((loan) => matchesDemoCase(loan, 'FUNDING_EXPIRED') && loan.status === 'STOPPED').length !== 1) throw new Error('DEMO-FUNDING-EXPIRED is not stopped');
  const expired = demoLoans.find((loan) => matchesDemoCase(loan, 'FUNDING_EXPIRED'));
  if (!expired || expired.cancellationReason !== 'FUNDING_EXPIRED') throw new Error('Expired loan reason mismatch');
  const expiredInvestment = investments.find((investment) => investment.loanId === expired.id);
  if (!expiredInvestment || expiredInvestment.status !== 'CANCELLED' || expiredInvestment.refundState !== 'REFUNDED') throw new Error('Expired investment is not REFUNDED');
  const batch = await ctx.batches.findOne({ loanId: expired.id, reason: 'FUNDING_EXPIRED' }).lean().exec();
  const itemCount = batch ? await ctx.items.countDocuments({ batchId: batch.id, status: 'COMPLETED' }).exec() : 0;
  if (!batch || batch.status !== 'COMPLETED' || itemCount !== 1) throw new Error('Funding refund batch is not completed');
  const overdueLoan = demoLoans.find((loan) => matchesDemoCase(loan, 'OVERDUE'));
  const overdueLedger = overdueLoan ? await ctx.ledger.findOne({ loanId: overdueLoan.id }).lean().exec() : null;
  if (!overdueLedger || !['POSTED', 'PAID', 'PROVIDER_MANAGED', 'NOT_READY'].includes(overdueLedger.collectionStatus)) {
    throw new Error('DEMO-OVERDUE-PENALTY ledger is not safely reconciled with Fineract');
  }
  const overdueCore = overdueLoan?.fineractLoanId
    ? await ctx.fineract.getLoan(String(overdueLoan.fineractLoanId))
    : null;
  const overdueProjection = overdueLoan && overdueCore
    ? await ctx.overdue.project(overdueLoan as any, overdueCore, verificationAsOf)
    : null;
  const expectedOverdueAccrued = overdueProjection?.installments.find(
    (item) => item.installmentNumber === overdueLedger?.installmentNumber,
  )?.accruedAmount;
  if (
    expectedOverdueAccrued === undefined ||
    number(overdueLedger.accruedAmount) !== number(expectedOverdueAccrued)
  ) {
    throw new Error(
      `DEMO-OVERDUE accrued amount mismatch: ledger=${overdueLedger?.accruedAmount ?? 'null'} expected=${expectedOverdueAccrued ?? 'null'}`,
    );
  }
  if (!overdueLoan?.fineractLoanId || !ctx.fineract.getOverdueChargeId()) {
    throw new Error('FINERACT_OVERDUE_CHARGE_ID is not visible to the backend seed context');
  }
  const providerCharges = await ctx.fineract.listLoanCharges(String(overdueLoan.fineractLoanId));
  const providerPenalty = providerCharges.find((charge) => charge.externalId === overdueLedger.fineractExternalId);
  const providerSummaryPenalty = number((await ctx.fineract.getLoan(String(overdueLoan.fineractLoanId)) as any)?.summary?.penaltyChargesOutstanding);
  if (
    (providerPenalty && number(providerPenalty.amountOutstanding ?? providerPenalty.amount) !== number(overdueLedger.accruedDelta)) ||
    (!providerPenalty && providerSummaryPenalty < number(overdueLedger.accruedDelta))
  ) {
    throw new Error(`Fineract overdue charge mismatch for ${CASES.OVERDUE}`);
  }
  const providerOverdueCore: any = await ctx.fineract.getLoan(String(overdueLoan.fineractLoanId));
  if (number(providerOverdueCore?.summary?.penaltyChargesOutstanding) < number(overdueLedger.accruedDelta)) {
    throw new Error('Fineract payoff source does not include the posted overdue penalty');
  }
  const earlyPayoff = demoLoans.find((loan) => matchesDemoCase(loan, 'PAYOFF'));
  if (earlyPayoff) {
    const quote = await ctx.loanService.getPayoffQuote(earlyPayoff.id, baseline.borrower.id, verificationDate);
    const scheduledInterest = number((earlyPayoff.acceptedRepaymentPreview as any)?.totalInterest);
    if (number(quote.accruedInterest) >= scheduledInterest || number(quote.outstandingPrincipal) !== 10_000_000) {
      throw new Error('DEMO-EARLY-PAYOFF-3D quote includes the full scheduled-term interest or wrong principal');
    }
  }
  const overduePayoff = await ctx.loanService.getPayoffQuote(overdueLoan.id, baseline.borrower.id, verificationDate);
  if (number(overduePayoff.lateFees) !== providerSummaryPenalty) {
    throw new Error(`DEMO-OVERDUE-PENALTY payoff penalty ${overduePayoff.lateFees} != Fineract ${providerSummaryPenalty}`);
  }
  const overduePolicy = await ctx.overduePolicy.getOverdueConfiguration();
  if (!overduePolicy.enabled || !overduePolicy.penaltyEnabled || overduePolicy.defaultAfterDays <= overduePolicy.penaltyStartAfterDays) {
    throw new Error('Admin overdue policy is missing or invalid');
  }
  const overdueSchedule = await ctx.loanService.getOfficialRepaymentSchedule(overdueLoan.id, baseline.borrower.id);
  const overdueFirst = overdueSchedule.installments.find((item) => item.installmentNumber === 1);
  const overdueSecond = overdueSchedule.installments.find((item) => item.installmentNumber === 2);
  if (
    !overdueFirst || Number(overdueFirst.penaltyDue) <= 0 ||
    !overdueSecond || Number(overdueSecond.penaltyDue) !== 0 ||
    !('overdueDays' in overdueSecond) || Number(overdueSecond.overdueDays) !== 0
  ) {
    throw new Error('DEMO-OVERDUE-PENALTY penalty is not attached to installment 1 in the official API');
  }
  const preDefault = demoLoans.find((loan) => matchesDemoCase(loan, 'PRE_DEFAULT'));
  if (!preDefault || preDefault.repaymentStatus === 'DEFAULTED' || Number(preDefault.overdueDays) >= overduePolicy.defaultAfterDays) {
    throw new Error('DEMO-PRE-DEFAULT crossed the default threshold unexpectedly');
  }
  const defaulted = demoLoans.find((loan) => matchesDemoCase(loan, 'DEFAULTED'));
  if (!defaulted || defaulted.repaymentStatus !== 'DEFAULTED' || !defaulted.defaultDebtSnapshot) {
    throw new Error('DEMO-DEFAULTED has no DEFAULTED status/snapshot');
  }
  for (const field of [
    'defaultedAt',
    'dpdAtDefault',
    'principalOutstanding',
    'normalInterestOutstanding',
    'overdueInterestOutstanding',
    'penaltyOutstanding',
    'unpaidFees',
    'interestOutstanding',
    'accumulatedPenaltyUntilDefault',
    'feeOutstanding',
    'totalOutstanding',
    'totalDebtAtDefault',
  ]) {
    if ((defaulted.defaultDebtSnapshot as any)[field] == null) throw new Error(`DEMO-DEFAULTED snapshot missing ${field}`);
  }
  const canonicalSnapshot: any = defaulted.defaultDebtSnapshot;
  if (number(canonicalSnapshot.interestOutstanding) <= 0 || number(canonicalSnapshot.accumulatedPenaltyUntilDefault) <= 0) {
    throw new Error('DEMO-DEFAULTED snapshot did not preserve pre-default interest and penalty');
  }
  if (number(canonicalSnapshot.totalOutstanding) !==
    number(canonicalSnapshot.principalOutstanding) +
    number(canonicalSnapshot.interestOutstanding) +
    number(canonicalSnapshot.accumulatedPenaltyUntilDefault) +
    number(canonicalSnapshot.feeOutstanding)) {
    throw new Error('DEMO-DEFAULTED canonical total does not equal its frozen components');
  }
  const defaultDetail: any = await ctx.loanService.getBorrowerLoanDetail(
    baseline.borrower.id,
    defaulted.id,
  );
  if (
    number(defaultDetail.defaultSnapshot?.principalOutstanding) !== number(canonicalSnapshot.principalOutstanding) ||
    number(defaultDetail.defaultSnapshot?.interestOutstanding) !== number(canonicalSnapshot.interestOutstanding) ||
    number(defaultDetail.defaultSnapshot?.penaltyOutstanding) !== number(canonicalSnapshot.accumulatedPenaltyUntilDefault) ||
    number(defaultDetail.defaultSnapshot?.totalOutstanding) !== number(canonicalSnapshot.totalOutstanding)
  ) {
    throw new Error('DEMO-DEFAULTED borrower API defaultSnapshot is not canonical');
  }
  const defaultLedgers = await ctx.ledger.find({ loanId: defaulted.id }).lean().exec();
  if (!defaultLedgers.length) throw new Error('DEMO-DEFAULTED overdue ledger is missing');
  const defaultedAt = new Date(defaulted.defaultDebtSnapshot.defaultedAt);
  const cutoffAt = new Date(defaultedAt.getTime() - 86_400_000);
  const cutoffLedgers = defaultLedgers.filter(
    (ledger) => new Date(ledger.asOfDate).getTime() === cutoffAt.getTime(),
  );
  const frozenBefore = cutoffLedgers.reduce(
    (sum, ledger) => sum + Math.max(number(ledger.outstandingAmount), number(ledger.accruedAmount)),
    0,
  );
  const frozenPenalty = number(
    (defaulted.defaultDebtSnapshot as any).accumulatedPenaltyUntilDefault ??
    (number((defaulted.defaultDebtSnapshot as any).overdueInterestOutstanding) +
      number((defaulted.defaultDebtSnapshot as any).penaltyOutstanding)),
  );
  if (cutoffLedgers.length === 0 || frozenBefore !== frozenPenalty) {
    throw new Error(`DEMO-DEFAULTED DPD90 freeze mismatch: ledger=${frozenBefore} snapshot=${frozenPenalty}`);
  }
  const defaultCore: any = await ctx.fineract.getLoan(String(defaulted.fineractLoanId));
  const frozenProjection = await ctx.overdue.project(defaulted as any, defaultCore as any, dateOnly(DEMO_REFERENCE_DATE));
  if (overduePolicy.stopPenaltyAtDefault && number(frozenProjection.remainingOverdueCharges) !== frozenPenalty) {
    throw new Error('DEMO-DEFAULTED penalty increased after default freeze');
  }
  const postDefaultProjection = await ctx.overdue.project(
    defaulted as any,
    defaultCore as any,
    new Date(defaultedAt.getTime() + 86_400_000),
  );
  if (overduePolicy.stopPenaltyAtDefault && number(postDefaultProjection.remainingOverdueCharges) !== frozenPenalty) {
    throw new Error('DEMO-DEFAULTED penalty changed on DPD92');
  }
  console.log(
    `[PASS] default freeze DPD90=${frozenPenalty} VND; ` +
    `DPD91=${number(frozenProjection.remainingOverdueCharges)} VND; ` +
    `DPD92=${number(postDefaultProjection.remainingOverdueCharges)} VND; ` +
    `interest=${number(canonicalSnapshot.interestOutstanding)} VND; ` +
    `total=${number(canonicalSnapshot.totalOutstanding)} VND`,
  );
  const multiMissed = demoLoans.find((loan) => matchesDemoCase(loan, 'REPAYMENT'));
  if (!multiMissed || Number((multiMissed.acceptedRepaymentPreview as any)?.installments?.filter((item: any) => new Date(item.dueDate).getTime() < dateOnly(DEMO_REFERENCE_DATE).getTime()).length ?? 0) < 3) {
    throw new Error('DEMO-MULTI-MISSED does not contain three missed installments');
  }
  if (number((multiMissed as any).actualOutstandingPrincipal ?? multiMissed.outstandingPrincipal) !== 10_000_000) {
    throw new Error('DEMO-MULTI-MISSED actual principal changed without a repayment');
  }
  const platformLoan = demoLoans.find((loan) => matchesDemoCase(loan, 'PLATFORM_FEE'));
  const platformFeeTransaction = platformLoan ? await ctx.feeTransactions.findOne({ loanId: platformLoan.id }).lean().exec() : null;
  if (!platformLoan || number(platformLoan.acceptedPlatformFee) <= 0 || platformFeeTransaction?.status !== 'POSTED') {
    throw new Error('DEMO-PLATFORM-FEE was not posted through PlatformFeeSettlementService');
  }
  const platformPolicy = await ctx.settings.getSection('platform-fee-policy');
  if (!platformPolicy.updatedAt || number(platformLoan.acceptedPlatformFee) !== number((await ctx.feePolicy.quote(10_000_000)).platformFee)) {
    throw new Error('DEMO-PLATFORM-FEE is missing a persisted policy snapshot');
  }
  const exposure = await ctx.exposures.findOne({ borrowerId: baseline.borrower.id }).lean().exec();
  const fundingReservations = exposure?.reservations?.filter((reservation) => reservation.loanId === LOAN_IDS.FUNDING) ?? [];
  if (fundingReservations.length !== 1 || number(fundingReservations[0]?.principal) !== 10_000_000) {
    throw new Error('DEMO-FUNDING credit-exposure reservation is missing or duplicated');
  }
  const active = demoLoans.filter((loan) => loan.status === 'ACTIVE' || loan.status === 'OVERDUE');
  if (active.length < 4) throw new Error(`Expected active/overdue demo loans, found ${active.length}`);
  if (investments.length < 6) throw new Error(`Expected demo investments, found ${investments.length}`);
  console.log(`[PASS] baseline users=2, demo loans=${demoLoans.length}, investments=${investments.length}`);
  console.log(`[PASS] investor final balance=${investorAccount.availableBalance} VND (expected ${expectedInvestorBalance}); borrower=${borrowerAccount.availableBalance} VND (expected ${expectedBorrowerBalance})`);
  console.log(`[PASS] overdue ledger=${overdueLedger.collectionStatus}; accrued=${overdueLedger.accruedAmount} VND (calculator=${expectedOverdueAccrued}); platform fee=${platformFeeTransaction.status}; funding reservation=${fundingReservations[0].principal} VND`);
}

export async function verifyDemo(): Promise<void> {
  assertDemoEnvironment();
  const ctx = await createContext();
  try {
    const baseline = await assertBaseline(ctx);
    await verifyFinal(ctx, baseline);
    await verifyBorrowerLoanDetails(ctx, baseline.borrower.id);
    await verifyDates(ctx, ['ACTIVE', 'REPAYMENT', 'PAYOFF', 'OVERDUE', 'PRE_DEFAULT', 'DEFAULTED', 'PLATFORM_FEE']);
    await verifyMonthlySchedules(ctx, ['ACTIVE', 'REPAYMENT', 'PAYOFF', 'OVERDUE', 'PRE_DEFAULT', 'DEFAULTED', 'PLATFORM_FEE']);
    await verifyJourneyDates(ctx);
    console.log('DEMO VERIFY: PASS');
  } finally {
    await ctx.app.close();
  }
}

export async function seedDemo(): Promise<void> {
  assertDemoEnvironment();
  const referenceDate = dateOnly(DEMO_REFERENCE_DATE);
  const ctx = await createContext();
  try {
    console.log('=== KLTN DEMO DATABASE ===');
    const baseline = await assertBaseline(ctx);
    console.log('[PASS] Baseline borrower');
    console.log('[PASS] Baseline investor');
    console.log(`[INFO] DEMO_RUN_ID=${ctx.demoRunId}`);
    await cleanupDemoData(ctx);
    const afterCleanup = await assertBaseline(ctx);
    if (number(afterCleanup.investorAccount.availableBalance) !== BASELINE_INVESTOR_BALANCE || number(afterCleanup.borrowerAccount.availableBalance) !== BASELINE_BORROWER_BALANCE) {
      throw new Error('Baseline balances are not restored after demo cleanup');
    }
    const products = await ctx.fineract.listLoanProducts();
    const rawProduct = products.find((candidate) => Number(candidate.id) === PRODUCT_ID && candidate.currency?.code === CURRENCY);
    if (!rawProduct) throw new Error(`Active VND Fineract loan product ${PRODUCT_ID} is unavailable`);
    const product = repaymentProduct(rawProduct);
    const borrowerClient = await ctx.fineract.findClient(baseline.borrower.id);
    if (!borrowerClient) throw new Error('Borrower Fineract client is unavailable');
    const demoClient = await ctx.fineract.ensureDemoClient({
      // Client identity must remain stable across provider fixture versions;
      // Fineract enforces mobileNo uniqueness and this is the existing demo client.
      externalId: 'p2p-demo-client-monthly-v2',
      fullName: 'KLTN Demo Borrower',
      phoneNumber: '+84900000887',
      activationDate: '2026-01-01',
    });
    if (!demoClient?.id) throw new Error('Demo Fineract client is unavailable');
    const policy = await ensureDemoPolicies(ctx);
    const charges = await ensureDemoCharges(ctx);
    if (!charges.overdueChargeId) throw new Error('FINERACT_OVERDUE_CHARGE_ID is not configured or usable in local Fineract');
    console.log(`[PASS] Fineract charges overdue=${charges.overdueChargeId} platform=${charges.platformChargeId}`);
    const funding = await createFundingCase(ctx, baseline, product, policy, false);
    console.log(`[PASS] ${CASES.FUNDING} loan=${funding.id} status=${funding.status}`);
    await createActiveCase(ctx, baseline, product, policy, 'ACTIVE', { clientId: String(demoClient.id), disbursementDate: '2026-09-26', fee: false });
    console.log(`[PASS] ${CASES.ACTIVE}`);
    await createActiveCase(ctx, baseline, product, policy, 'REPAYMENT', {
      clientId: String(demoClient.id),
      disbursementDate: '2026-05-01',
      fee: false,
    });
    console.log(`[PASS] ${CASES.REPAYMENT}`);
    await createActiveCase(ctx, baseline, product, policy, 'PAYOFF', { clientId: String(demoClient.id), disbursementDate: '2026-09-20', fee: false });
    console.log(`[PASS] ${CASES.PAYOFF}`);
    // Current demo policy has a three-day grace period. Start this case three
    // days earlier so the reference date exercises a real penalty accrual
    // without changing the production formula or policy.
    await createActiveCase(ctx, baseline, product, policy, 'OVERDUE', { clientId: String(demoClient.id), disbursementDate: '2026-08-23', fee: false, providerPenaltyAvailable: true });
    console.log(`[PASS] ${CASES.OVERDUE}`);
    await createActiveCase(ctx, baseline, product, policy, 'PRE_DEFAULT', {
      clientId: String(demoClient.id),
      disbursementDate: '2026-07-31',
      fee: false,
    });
    console.log(`[PASS] ${CASES.PRE_DEFAULT} threshold=${policy.defaultAfterDays}d`);
    await createActiveCase(ctx, baseline, product, policy, 'DEFAULTED', {
      clientId: String(demoClient.id),
      disbursementDate: '2026-05-27',
      fee: false,
      providerPenaltyAvailable: true,
    });
    console.log(`[PASS] ${CASES.DEFAULTED} threshold=${policy.defaultAfterDays}d`);
    await createActiveCase(ctx, baseline, product, policy, 'PLATFORM_FEE', { clientId: String(demoClient.id), disbursementDate: '2026-09-26', fee: true });
    console.log(`[PASS] ${CASES.PLATFORM_FEE}`);
    await createFundingCase(ctx, baseline, product, policy, true);
    console.log(`[PASS] ${CASES.FUNDING_EXPIRED} cancellation + refund batch`);
    await verifyDates(ctx, ['ACTIVE', 'REPAYMENT', 'PAYOFF', 'OVERDUE', 'PRE_DEFAULT', 'DEFAULTED', 'PLATFORM_FEE']);
    await verifyMonthlySchedules(ctx, ['ACTIVE', 'REPAYMENT', 'PAYOFF', 'OVERDUE', 'PRE_DEFAULT', 'DEFAULTED', 'PLATFORM_FEE']);
    await verifyFinal(ctx, baseline);
    await verifyBorrowerLoanDetails(ctx, baseline.borrower.id);
    await verifyJourneyDates(ctx);
    console.log(`[INFO] DEMO_REFERENCE_DATE=${referenceDate.toISOString().slice(0, 10)}`);
    console.log('DEMO READY: YES');
  } finally {
    await ctx.app.close();
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/seed-demo.ts')) {
  seedDemo().catch((error) => {
    console.error(`DEMO READY: NO\n${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
