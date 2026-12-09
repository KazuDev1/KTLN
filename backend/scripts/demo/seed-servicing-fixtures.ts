import 'dotenv/config';
import { createHash } from 'node:crypto';
import { createConnection, type Connection, type ClientSession } from 'mongoose';
import { toDecimal128 } from '../../src/common/utils/decimal.util';
import { encodeCrockfordBase32 } from '../../src/common/utils/id-generator';
import { Contract, ContractSchema } from '../../src/modules/contract/schemas/contract.schema';
import { Investment, InvestmentSchema } from '../../src/modules/investment/schemas/investment.schema';
import { buildCurrentOwnershipSnapshot } from '../../src/modules/investor-settlement/investor-settlement.policy';
import {
  InvestorSettlementRequest,
  InvestorSettlementRequestSchema,
} from '../../src/modules/investor-settlement/schemas/investor-settlement-request.schema';
import { Loan, LoanSchema } from '../../src/modules/loan/schemas/loan.schema';
import { Payment, PaymentSchema } from '../../src/modules/payment/schemas/payment.schema';
import { BlockchainService, sha256Canonical } from '../../src/modules/blockchain/blockchain.service';

const DAY = 86_400_000;
const DEMO_CASE = 'DEMO-BORROWER-APPLICATION';
const LABEL = 'DEMO-SERVICING:';
const plans = {
  repayment: 'Giữ 1 khoản chờ giải ngân, tạo 1 khoản trả đúng hạn và 1 khoản quá hạn.',
  reconciliation: 'Tạo 1 giao dịch hoàn trả nhà đầu tư bị lỗi trên khoản đã trả kỳ đầu.',
  payoff: 'Tất toán khoản đã trả kỳ đầu và lưu đề nghị tất toán mẫu đã hoàn tất.',
};
type Stage = keyof typeof plans;

function seedId(prefix: string, key: string) {
  const bytes = createHash('sha256').update(LABEL + key).digest().subarray(0, 16);
  return `${prefix}_${encodeCrockfordBase32(bytes)}`;
}

function models(db: Connection) {
  return {
    loans: db.model(Loan.name, LoanSchema),
    contracts: db.model(Contract.name, ContractSchema),
    investments: db.model(Investment.name, InvestmentSchema),
    payments: db.model(Payment.name, PaymentSchema),
    settlements: db.model(InvestorSettlementRequest.name, InvestorSettlementRequestSchema),
  };
}

async function seed(stage: Stage, db: Connection, session: ClientSession) {
  const { loans, contracts, investments, payments, settlements } = models(db);
  const funded = await loans.find({ demoCase: DEMO_CASE, fundedAt: { $ne: null } })
    .sort({ submittedAt: 1, id: 1 }).session(session).exec();
  if (funded.length !== 3) throw new Error('Expected exactly 3 fully funded loans from the demo funding seed.');
  const positions = await investments.find({ loanId: { $in: funded.map((loan) => loan.id) } }).session(session).exec();
  const agreements = await contracts.find({ loanId: { $in: funded.map((loan) => loan.id) }, scope: 'FUNDED', status: 'ACTIVE' })
    .session(session).lean().exec();
  if (agreements.length !== 3 || funded.some((loan) => loan.fineractLoanId || loan.actualDisbursementDate ||
      Number(loan.amount.toString()) !== Number(loan.fundedAmount.toString()))) {
    throw new Error('Expected three demo final agreements with no provider loan or provider disbursement.');
  }
  for (const loan of funded) {
    const linked = positions.filter((position) => position.loanId === loan.id);
    if (!linked.length || linked.some((position) =>
      position.fundingIdempotencyKey !== `demo:borrower-funding:v1:${loan.id}:${position.investorId}` ||
      position.fundingMovementId || position.sourceSavingsAccountId) ||
      linked.reduce((total, position) => total + Number(position.amount.toString()), 0) !== Number(loan.amount.toString())) {
      throw new Error('Unexpected or real funding position found on a demo loan.');
    }
  }

  const [paidLoan, lateLoan] = funded;
  const now = new Date();
  const paidAgreement = agreements.find((contract) => contract.loanId === paidLoan.id)!;
  const first = paidAgreement.termsSnapshot.repaymentSchedule?.[0] as { principal: number; interest: number; dueDate: string } | undefined;
  if (!first || !Number.isSafeInteger(first.principal) || first.principal <= 0 ||
      !Number.isSafeInteger(first.interest) || first.interest < 0) {
    throw new Error('The demo final agreement has no valid first installment.');
  }
  function dates(loan: Loan) {
    const disbursed = new Date(loan.fundedAt!.getTime() + DAY);
    const schedule = agreements.find((contract) => contract.loanId === loan.id)?.termsSnapshot.repaymentSchedule;
    const firstDue = new Date(schedule?.[0]?.dueDate ?? '');
    const secondDue = new Date(schedule?.[1]?.dueDate ?? '');
    if (!(firstDue > disbursed && firstDue < now && secondDue > firstDue)) {
      throw new Error('Funding dates are too recent for the demo timeline. Seed a fresh demo database with the current funding script.');
    }
    return { disbursed, firstDue, secondDue };
  }
  const paidDates = dates(paidLoan);
  const lateDates = dates(lateLoan);
  const repaymentId = seedId('pay', `installment:${paidLoan.id}`);
  const markedRepayment = await payments.findOne({
    id: repaymentId, externalReference: LABEL + 'INSTALLMENT-1',
  }).session(session).lean().exec();

  if (stage === 'repayment') {
    if (markedRepayment) return;
    if (funded.some((loan) => loan.status !== 'FUNDED') ||
        await payments.exists({ loanId: { $in: funded.map((loan) => loan.id) } }).session(session)) {
      throw new Error('The demo loans already have servicing data.');
    }
    await payments.create([{
      id: repaymentId, idempotencyKey: repaymentId, userId: paidLoan.borrowerId, loanId: paidLoan.id,
      type: 'REPAYMENT', status: 'COMPLETED', installmentNumber: 1,
      amount: toDecimal128(first.principal + first.interest),
      principalAmount: toDecimal128(first.principal), interestAmount: toDecimal128(first.interest),
      feeAmount: toDecimal128(0), penaltyAmount: toDecimal128(0), earlySettlementFeeAmount: toDecimal128(0),
      dueAt: paidDates.firstDue, completedAt: paidDates.firstDue, createdAt: paidDates.firstDue,
      externalReference: LABEL + 'INSTALLMENT-1',
    }], { session });
    await loans.updateOne({ id: paidLoan.id }, { $set: {
      status: 'ACTIVE', disbursedAt: paidDates.disbursed, activatedAt: paidDates.disbursed,
      outstandingPrincipal: toDecimal128(Number(paidLoan.amount.toString()) - first.principal),
      nextInstallmentDueAt: paidDates.secondDue,
      servicingScheduleAvailable: false,
    } }, { session, runValidators: true }).exec();
    await loans.updateOne({ id: lateLoan.id }, { $set: {
      status: 'OVERDUE', disbursedAt: lateDates.disbursed, activatedAt: lateDates.disbursed,
      repaymentStatus: 'OVERDUE', overdueDays: Math.floor((now.getTime() - lateDates.firstDue.getTime()) / DAY),
      nextInstallmentDueAt: lateDates.firstDue, servicingScheduleAvailable: false,
    } }, { session, runValidators: true }).exec();
    return;
  }

  if (!markedRepayment) throw new Error('Run the demo repayment seed first.');
  if (stage === 'reconciliation') {
    const payout = positions.find((position) => position.loanId === paidLoan.id)!;
    const ratio = Number(payout.amount.toString()) / Number(paidLoan.amount.toString());
    const principal = Math.round(first.principal * ratio);
    const interest = Math.round(first.interest * ratio);
    const externalReference = LABEL + 'FAILED-INVESTOR-RETURN';
    await payments.updateOne({ id: seedId('pay', `failed-return:${payout.id}`), externalReference }, { $setOnInsert: {
      idempotencyKey: seedId('pay', `failed-return:${payout.id}`),
      userId: payout.investorId, investmentId: payout.id, borrowerRepaymentId: repaymentId, loanId: paidLoan.id,
      type: 'INVESTOR_RETURN', status: 'FAILED', amount: toDecimal128(principal + interest),
      principalAmount: toDecimal128(principal), interestAmount: toDecimal128(interest),
      feeAmount: toDecimal128(0), penaltyAmount: toDecimal128(0), earlySettlementFeeAmount: toDecimal128(0),
    } }, { session, upsert: true, runValidators: true }).exec();
    return;
  }

  const payoffId = seedId('pay', `payoff:${paidLoan.id}`);
  const payoffReference = LABEL + 'FULL-PAYOFF';
  if (await payments.exists({ id: payoffId, externalReference: payoffReference }).session(session)) return;
  if (paidLoan.status !== 'ACTIVE' || lateLoan.status !== 'OVERDUE') {
    throw new Error('Expected the ACTIVE and OVERDUE loans produced by the repayment seed.');
  }
  const ownership = buildCurrentOwnershipSnapshot(positions.filter((position) => position.loanId === paidLoan.id));
  if (!ownership.length) throw new Error('Demo payoff is missing investor positions.');
  const principal = Number(paidLoan.outstandingPrincipal.toString());
  if (!Number.isSafeInteger(principal) || principal <= 0) throw new Error('Invalid demo outstanding principal.');
  await payments.create([{
    id: payoffId, idempotencyKey: payoffId, userId: paidLoan.borrowerId, loanId: paidLoan.id, externalReference: payoffReference,
    type: 'REPAYMENT', repaymentMode: 'FULL_PAYOFF', status: 'COMPLETED',
    amount: toDecimal128(principal), principalAmount: toDecimal128(principal),
    interestAmount: toDecimal128(0), feeAmount: toDecimal128(0),
    penaltyAmount: toDecimal128(0), earlySettlementFeeAmount: toDecimal128(0),
    completedAt: now, payoffSnapshot: { settlementInitiator: 'INVESTOR_REQUEST', demo: true },
  }], { session });
  await settlements.create([{
    id: seedId('isr', `payoff:${paidLoan.id}`), loanId: paidLoan.id, borrowerId: paidLoan.borrowerId,
    initiatorInvestorId: ownership[0].investorId, initiatingInvestmentId: ownership[0].investmentId,
    status: 'COMPLETED', paymentId: payoffId, completedAt: now, expiresAt: now,
    ownershipSnapshot: ownership, previewSnapshot: { demo: true, principal, futureInterestWaived: true },
  }], { session });
  await loans.updateOne({ id: paidLoan.id, status: 'ACTIVE' }, { $set: {
    status: 'COMPLETED', outstandingPrincipal: toDecimal128(0), nextInstallmentDueAt: null, settledAt: now,
  } }, { session, runValidators: true }).exec();
  for (const position of positions.filter((item) => item.loanId === paidLoan.id)) {
    await investments.updateOne({ id: position.id }, { $set: {
      status: 'COMPLETED',
    } }, { session, runValidators: true }).exec();
  }
}

async function main() {
  const [stage, flag = '--dry-run', ...extra] = process.argv.slice(2);
  if (!Object.hasOwn(plans, stage) || !['--dry-run', '--apply'].includes(flag) || extra.length) {
    throw new Error('Use repayment, reconciliation or payoff with --dry-run or --apply.');
  }
  const scenario = stage as Stage;
  if (flag === '--dry-run') {
    console.info(`[DRY-RUN] ${plans[scenario]}`);
    return;
  }
  const { NODE_ENV, MONGODB_URI, MONGODB_DB_NAME } = process.env;
  if (NODE_ENV !== 'development' || !MONGODB_URI ||
      !/^mongodb:\/\/(?:[^/@]+@)?(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?]|$)/i.test(MONGODB_URI) ||
      !MONGODB_DB_NAME || !/^[a-z0-9_]+$/i.test(MONGODB_DB_NAME)) {
    throw new Error('Use NODE_ENV=development and configure a local MongoDB database.');
  }
  const db = await createConnection(MONGODB_URI, { dbName: MONGODB_DB_NAME, serverSelectionTimeoutMS: 10_000 }).asPromise();
  try {
    await db.transaction((session) => seed(scenario, db, session));
    if (process.env.BLOCKCHAIN_ENABLED === 'true' && (scenario === 'repayment' || scenario === 'payoff')) {
      const blockchain = new BlockchainService();
      const { loans, investments, payments } = models(db);
      const funded = await loans.find({ demoCase: DEMO_CASE, fundedAt: { $ne: null } })
        .sort({ submittedAt: 1, id: 1 }).lean().exec();
      const [paidLoan, lateLoan] = funded;
      if (scenario === 'repayment' && paidLoan && lateLoan) {
        const tasks: Array<Promise<unknown>> = [paidLoan, lateLoan].flatMap((targetLoan) => {
          const disbursedAt = targetLoan.disbursedAt ?? new Date(targetLoan.fundedAt!.getTime() + DAY);
          const principal = String(Math.round(Number(targetLoan.amount.toString())));
          return [
            blockchain.recordWorkflowEvent({
              aggregateType: 'LOAN',
              aggregateId: targetLoan.id,
              eventType: 'LOAN_DISBURSED',
              actorRole: 'ADMIN',
              actorId: 'DEMO_STAFF',
              subjectId: targetLoan.borrowerId,
              idempotencyKey: `loan-disbursed:${targetLoan.id}`,
              occurredAt: disbursedAt,
              details: {
                amount: principal,
                currency: String(targetLoan.currency ?? 'VND'),
                disbursementHash: sha256Canonical({
                  actualDisbursementDate: disbursedAt.toISOString(),
                  loanId: targetLoan.id,
                  amount: principal,
                }),
              },
            }),
            blockchain.recordWorkflowEvent({
              aggregateType: 'LOAN',
              aggregateId: targetLoan.id,
              eventType: 'LOAN_STATUS_CHANGED',
              actorRole: 'SYSTEM',
              actorId: 'SYSTEM',
              subjectId: targetLoan.borrowerId,
              idempotencyKey: `demo:status:${targetLoan === paidLoan ? 'ACTIVE' : 'OVERDUE'}:${targetLoan.id}`,
              occurredAt: disbursedAt,
              details: { fromStatus: 'FUNDED', toStatus: targetLoan === paidLoan ? 'ACTIVE' : 'OVERDUE' },
            }),
          ];
        });
        const installmentId = seedId('pay', `installment:${paidLoan.id}`);
        const installment = await payments.findOne({ id: installmentId }).lean().exec();
        if (installment) {
          const amount = String(Math.round(Number(installment.amount.toString())));
          const installmentAt = installment.completedAt ?? installment.createdAt ?? new Date();
          tasks.push(
            blockchain.recordWorkflowEvent({
              aggregateType: 'LOAN',
              aggregateId: paidLoan.id,
              eventType: 'LOAN_REPAYMENT_RECORDED',
              actorRole: 'BORROWER',
              actorId: paidLoan.borrowerId,
              subjectId: paidLoan.borrowerId,
              idempotencyKey: `repayment:${installment.id}`,
              occurredAt: installmentAt,
              details: {
                repaymentId: installment.id,
                amount,
                currency: String(paidLoan.currency ?? 'VND'),
                repaymentMode: 'INSTALLMENT',
                paymentHash: createHash('sha256').update(`${installment.id}:${amount}:DEMO`).digest('hex'),
              },
            }),
          );
          const positions = await investments.find({ loanId: paidLoan.id }).sort({ id: 1 }).lean().exec();
          const pTotal = Number(installment.principalAmount?.toString() ?? 0);
          const iTotal = Number(installment.interestAmount?.toString() ?? 0);
          const loanAmt = Number(paidLoan.amount.toString());
          for (const pos of positions) {
            const ratio = Number(pos.amount.toString()) / loanAmt;
            tasks.push(
              blockchain.recordWorkflowEvent({
                aggregateType: 'LOAN',
                aggregateId: paidLoan.id,
                eventType: 'INVESTOR_REPAYMENT_ALLOCATED',
                actorRole: 'INVESTOR',
                actorId: pos.investorId,
                subjectId: paidLoan.borrowerId,
                idempotencyKey: `repayment-allocation:${installment.id}:${pos.id}`,
                occurredAt: installmentAt,
                details: {
                  investmentId: pos.id,
                  repaymentId: installment.id,
                  principalAmount: String(Math.round(pTotal * ratio)),
                  interestAmount: String(Math.round(iTotal * ratio)),
                  compensationAmount: '0',
                  currency: String(paidLoan.currency ?? 'VND'),
                },
              }),
            );
          }
        }
        await Promise.all(tasks);
      } else if (scenario === 'payoff' && paidLoan) {
        const payoffId = seedId('pay', `payoff:${paidLoan.id}`);
        const payoff = await payments.findOne({ id: payoffId }).lean().exec();
        if (payoff) {
          const amount = String(Math.round(Number(payoff.amount.toString())));
          const settledAt = payoff.completedAt ?? paidLoan.settledAt ?? new Date();
          await Promise.all([
            blockchain.recordWorkflowEvent({
              aggregateType: 'LOAN',
              aggregateId: paidLoan.id,
              eventType: 'LOAN_REPAYMENT_RECORDED',
              actorRole: 'BORROWER',
              actorId: paidLoan.borrowerId,
              subjectId: paidLoan.borrowerId,
              idempotencyKey: `repayment:${payoff.id}`,
              occurredAt: settledAt,
              details: {
                repaymentId: payoff.id,
                amount,
                currency: String(paidLoan.currency ?? 'VND'),
                repaymentMode: 'FULL_PAYOFF',
                paymentHash: createHash('sha256').update(`${payoff.id}:${amount}:DEMO-PAYOFF`).digest('hex'),
              },
            }),
            blockchain.recordWorkflowEvent({
              aggregateType: 'LOAN',
              aggregateId: paidLoan.id,
              eventType: 'LOAN_STATUS_CHANGED',
              actorRole: 'SYSTEM',
              actorId: 'SYSTEM',
              subjectId: paidLoan.borrowerId,
              idempotencyKey: `demo:status:COMPLETED:${paidLoan.id}`,
              occurredAt: settledAt,
              details: { fromStatus: 'ACTIVE', toStatus: 'COMPLETED' },
            }),
          ]);
        }
      }
      console.info(`Fabric confirmed demo ${scenario} workflow events.`);
    }
    console.info(`Demo scenario ready: ${scenario}. No Fineract or wallet movements.`);
  } finally {
    await db.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Demo servicing seed failed.');
  process.exitCode = 1;
});
