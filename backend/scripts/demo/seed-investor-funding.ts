import 'dotenv/config';
import { createHash } from 'node:crypto';
import { createConnection } from 'mongoose';
import { toDecimal128 } from '../../src/common/utils/decimal.util';
import { encodeCrockfordBase32 } from '../../src/common/utils/id-generator';
import { Investment, InvestmentSchema } from '../../src/modules/investment/schemas/investment.schema';
import { Loan, LoanSchema } from '../../src/modules/loan/schemas/loan.schema';
import { BlockchainService } from '../../src/modules/blockchain/blockchain.service';

const BORROWER_CASE = 'DEMO-BORROWER-APPLICATION';
const SEED_SOURCE = 'pera-demo-customers-v1';
const FUNDING_PREFIX = 'demo:borrower-funding:v1:';

// Each inner array describes one loan. Investor slots are zero-based.
const scenarios = [
  [{ investor: 0, percent: 25 }],
  [{ investor: 1, percent: 100 }],
  [{ investor: 2, percent: 20 }, { investor: 3, percent: 30 }],
  [{ investor: 0, percent: 50 }, { investor: 2, percent: 50 }],
  [{ investor: 3, percent: 40 }],
  [{ investor: 1, percent: 100 }],
];

function fundingPlan(amount: number, index: number) {
  if (!Number.isSafeInteger(amount) || amount < 1) throw new Error('Invalid demo loan amount.');
  const contributions = scenarios[index].map(({ investor, percent }) => ({
    investor, amount: Math.floor(amount * percent / 100),
  }));
  const targetPercent = scenarios[index].reduce((sum, item) => sum + item.percent, 0);
  const targetAmount = Math.floor(amount * targetPercent / 100);
  const last = contributions[contributions.length - 1];
  last.amount += targetAmount - contributions.reduce((sum, item) => sum + item.amount, 0);
  if (targetAmount > amount || contributions.some((item) => item.amount < 1)) {
    throw new Error('Invalid demo funding allocation.');
  }
  return { contributions, fundedAmount: targetAmount, full: targetAmount === amount };
}

function investmentId(key: string) {
  const bytes = createHash('sha256').update(key).digest().subarray(0, 16);
  return `inv_${encodeCrockfordBase32(bytes)}`;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some((arg) => !['--dry-run', '--apply'].includes(arg))) {
    throw new Error('Use --dry-run or --apply.');
  }
  if (!args.includes('--apply')) {
    console.table(scenarios.map((_, index) => {
      const amount = (index + 2) * 6_000_000;
      const plan = fundingPlan(amount, index);
      return { loan: index + 1, amount, invested: plan.fundedAmount, investors: plan.contributions.length, status: plan.full ? 'FUNDED' : 'FUNDING' };
    }));
    return;
  }

  const { NODE_ENV, MONGODB_URI, MONGODB_DB_NAME } = process.env;
  if (NODE_ENV !== 'development' || !MONGODB_URI ||
      !/^mongodb:\/\/(?:[^/@]+@)?(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?]|$)/i.test(MONGODB_URI) ||
      !MONGODB_DB_NAME || !/^[a-z0-9_]+$/i.test(MONGODB_DB_NAME)) {
    throw new Error('Use NODE_ENV=development and configure a local MongoDB database.');
  }

  const db = await createConnection(MONGODB_URI, {
    dbName: MONGODB_DB_NAME, serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  try {
    const loans = db.model(Loan.name, LoanSchema);
    const investments = db.model(Investment.name, InvestmentSchema);
    const users = db.collection<{ id: string }>('users');
    let inserted = 0;
    let skipped = 0;
    await db.transaction(async (session) => {
      inserted = 0;
      skipped = 0;
      const investors = await users.find({
        seedSource: SEED_SOURCE, seedComplete: true, primaryRole: 'INVESTOR',
        ekycStatus: 'APPROVED', enabled: true, deletedAt: null,
      }, { session }).sort({ createdAt: 1, id: 1 }).toArray();
      if (investors.length !== 4) throw new Error(`Expected 4 approved demo investors; found ${investors.length}.`);
      const investorIds = investors.map((investor) => investor.id);
      const approvedProfileCount = await db.collection('ekyc_profiles').countDocuments({
        userId: { $in: investorIds }, status: 'APPROVED',
      }, { session });
      if (approvedProfileCount !== 4) throw new Error('Every demo investor must have an approved eKYC profile.');

      const demoLoans = await loans.find({ demoCase: BORROWER_CASE }).sort({ submittedAt: 1, id: 1 }).session(session).exec();
      if (demoLoans.length !== scenarios.length) throw new Error(`Expected 6 demo loan applications; found ${demoLoans.length}.`);
      if (new Set(demoLoans.map((loan) => loan.borrowerId)).size !== scenarios.length) {
        throw new Error('Expected one demo loan per borrower.');
      }
      for (const [index, loan] of demoLoans.entries()) {
        const plan = fundingPlan(Number(loan.amount.toString()), index);
        const status = plan.full ? 'FUNDED' : 'FUNDING';
        const expected = plan.contributions.map(({ investor, amount }) => {
          const investorId = investors[investor].id;
          const key = `${FUNDING_PREFIX}${loan.id}:${investorId}`;
          return { id: investmentId(key), investorId, amount, key };
        });
        const current = await investments.find({ loanId: loan.id }).session(session).exec();
        if (current.length) {
          const serviced = plan.full && ['ACTIVE', 'OVERDUE', 'COMPLETED'].includes(loan.status);
          const allowedInvestmentStatuses = loan.status === 'COMPLETED' && serviced
            ? ['COMPLETED'] : ['CONFIRMED'];
          const same = current.length === expected.length && expected.every((entry) =>
            current.some((investment) => investment.id === entry.id &&
              investment.fundingIdempotencyKey === entry.key && investment.investorId === entry.investorId &&
              Number(investment.amount.toString()) === entry.amount && allowedInvestmentStatuses.includes(investment.status)),
          );
          if (!same || (!serviced && loan.status !== status) || Number(loan.fundedAmount.toString()) !== plan.fundedAmount) {
            throw new Error(`Conflicting investment or loan state for demo loan ${index + 1}.`);
          }
          skipped += current.length;
          continue;
        }
        if (loan.status !== 'APPLICATION' || !['RECEIVED', 'REVIEW'].includes(loan.applicationStep ?? '') || loan.applicationSignatureStatus !== 'SIGNED' ||
            Number(loan.fundedAmount.toString()) !== 0 || Number(loan.reservedFundingAmount.toString()) !== 0 ||
            expected.some((entry) => entry.investorId === loan.borrowerId)) {
          throw new Error(`Demo loan ${index + 1} is not an untouched, signed application.`);
        }
        await investments.insertMany(expected.map((entry) => ({
          id: entry.id, investorId: entry.investorId, borrowerId: loan.borrowerId, loanId: loan.id,
          amount: toDecimal128(entry.amount), fundingIdempotencyKey: entry.key,
          status: 'CONFIRMED',
        })), { session });
        if (!loan.submittedAt) throw new Error('Demo application is missing its submission date.');
        const fundingStartedAt = new Date(loan.submittedAt.getTime() + 86_400_000);
        const result = await loans.updateOne({ id: loan.id, status: 'APPLICATION', applicationStep: { $in: ['RECEIVED', 'REVIEW'] }, demoCase: BORROWER_CASE }, { $set: {
          status, applicationStep: null, fundedAmount: toDecimal128(plan.fundedAmount), fundingStartedAt,
          fundedAt: plan.full ? fundingStartedAt : null,
          // These are display fixtures. A missing deadline keeps them closed to new funding requests.
          fundingExpiresAt: null,
          decisionOutcome: 'APPROVED', requiresHumanDecision: false,
        } }, { session, runValidators: true }).exec();
        if (result.matchedCount !== 1) throw new Error(`Demo loan ${index + 1} changed while seeding.`);
        inserted += expected.length;
      }
    });
    console.info(`Demo funding: ${inserted} created, ${skipped} already seeded. No ledger or wallet movements.`);
    if (process.env.BLOCKCHAIN_ENABLED === 'true') {
      const blockchain = new BlockchainService();
      const demoLoans = await loans.find({ demoCase: BORROWER_CASE }).sort({ submittedAt: 1, id: 1 }).exec();
      for (const loan of demoLoans) {
        const principal = Math.round(Number(loan.amount.toString()));
        const approvedAt = loan.submittedAt ? new Date(loan.submittedAt.getTime() + 3_600_000) : new Date();
        const fundingAt = loan.fundingStartedAt ?? new Date(approvedAt.getTime() + 3_600_000);
        await blockchain.recordWorkflowEvent({
          aggregateType: 'LOAN',
          aggregateId: loan.id,
          eventType: 'LOAN_STATUS_CHANGED',
          actorRole: 'ADMIN',
          actorId: 'DEMO_STAFF',
          subjectId: loan.borrowerId,
          idempotencyKey: `demo:status:APPROVED:${loan.id}`,
          occurredAt: approvedAt,
          details: { fromStatus: 'APPLICATION', toStatus: 'FUNDING' },
        });
        await blockchain.recordWorkflowEvent({
          aggregateType: 'LOAN',
          aggregateId: loan.id,
          eventType: 'LOAN_STATUS_CHANGED',
          actorRole: 'ADMIN',
          actorId: 'DEMO_STAFF',
          subjectId: loan.borrowerId,
          idempotencyKey: `demo:status:FUNDING:${loan.id}`,
          occurredAt: fundingAt,
          details: { fromStatus: 'APPROVED', toStatus: 'FUNDING' },
        });
        const loanInvestments = await investments.find({ loanId: loan.id }).sort({ id: 1 }).exec();
        for (const inv of loanInvestments) {
          const invAmount = Math.round(Number(inv.amount.toString()));
          const ownershipBps = Math.max(1, Math.min(10000, Math.round((invAmount / principal) * 10000)));
          const event = await blockchain.recordWorkflowEvent({
            aggregateType: 'LOAN',
            aggregateId: loan.id,
            eventType: 'INVESTMENT_COMMITTED',
            actorRole: 'INVESTOR',
            actorId: inv.investorId,
            subjectId: loan.borrowerId,
            idempotencyKey: `investment-committed:${inv.id}`,
            occurredAt: inv.acceptedAt ?? inv.createdAt ?? fundingAt,
            details: {
              investmentId: inv.id,
              loanId: loan.id,
              amount: String(invAmount),
              currency: String(loan.currency ?? 'VND'),
              ownershipBps: String(ownershipBps),
              signatureMethod: 'HANDWRITTEN',
              ...(loan.signedApplicationContractHash ? { contractHash: loan.signedApplicationContractHash } : {}),
            },
          });
          if (event.transactionId && !inv.blockchainTxId) {
            await investments.updateOne({ id: inv.id }, { $set: { blockchainTxId: event.transactionId } }).exec();
          }
        }
        if (loan.fundedAt) {
          await blockchain.recordWorkflowEvent({
            aggregateType: 'LOAN',
            aggregateId: loan.id,
            eventType: 'LOAN_STATUS_CHANGED',
            actorRole: 'SYSTEM',
            actorId: 'SYSTEM',
            subjectId: loan.borrowerId,
            idempotencyKey: `demo:status:FUNDED:${loan.id}`,
            occurredAt: loan.fundedAt,
            details: { fromStatus: 'FUNDING', toStatus: 'FUNDED' },
          });
        }
      }
      console.info(`Fabric confirmed demo funding workflow events for ${demoLoans.length} loans.`);
    }
  } finally {
    await db.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Demo funding seed failed.');
  process.exitCode = 1;
});
