import { Injectable, Optional } from '@nestjs/common';
import { allocateEarlySettlementPool } from '@modules/loan/early-settlement.policy';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  decimalToScaledInteger,
  toDecimal128,
} from '@common/utils/decimal.util';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { BankingService } from '@modules/banking/banking.service';
import { FineractService } from '@modules/fineract/fineract.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { Payment } from './schemas/payment.schema';
import { AutoInvestConfig } from '@modules/auto-invest/schemas/auto-invest-config.schema';
import {
  outstandingOwnershipCents,
  outstandingOwnershipVnd,
} from '@modules/investment/investment-ownership';
import { createHash, randomUUID } from 'crypto';
import { BlockchainService } from '@modules/blockchain/blockchain.service';

type AllocationRow = {
  investment: Investment;
  principal: bigint;
  interest: bigint;
  compensation?: bigint;
};

type RepaymentBreakdown = {
  principal: bigint;
  interest: bigint;
};

export function calculateAutoInvestRepaymentCounters(input: {
  activePrincipal: bigint;
  autoReinvest: boolean;
  eligibleAmount: bigint;
  interestReturned: bigint;
  principalReturned: bigint;
  reservedAmount: bigint;
  totalBudget: bigint;
}) {
  const nextActivePrincipal =
    input.activePrincipal > input.principalReturned
      ? input.activePrincipal - input.principalReturned
      : 0n;
  const remainingCapacity =
    input.totalBudget > nextActivePrincipal + input.reservedAmount
      ? input.totalBudget - nextActivePrincipal - input.reservedAmount
      : 0n;
  const reinvestableReturn = input.autoReinvest
    ? input.principalReturned + input.interestReturned
    : 0n;
  const requestedEligible = input.eligibleAmount + reinvestableReturn;
  return {
    activePrincipal: nextActivePrincipal,
    eligibleAmount:
      requestedEligible < remainingCapacity
        ? requestedEligible
        : remainingCapacity,
  };
}

@Injectable()
export class InvestorRepaymentAllocationService {
  constructor(
    @InjectModel(Payment.name)
    private readonly payments: Model<Payment>,
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment>,
    @InjectModel(Loan.name)
    private readonly loans: Model<Loan>,
    private readonly banking: BankingService,
    private readonly fineract: FineractService,
    private readonly financialMovements: FinancialMovementService,
    private readonly transactions: TransactionManagerService,
    @Optional()
    @InjectModel(AutoInvestConfig.name)
    private readonly autoInvestConfigs?: Model<AutoInvestConfig>,
    @Optional() private readonly blockchain?: BlockchainService,
  ) {}

  async retryInvestorReturn(paymentId: string): Promise<Payment> {
    const payout = await this.payments
      .findOne({ id: paymentId, type: 'INVESTOR_RETURN' })
      .exec();
    if (!payout || payout.externalReference?.startsWith('DEMO-SERVICING:')) {
      throw new AppException(ErrorCode.FINANCIAL_MOVEMENT_NOT_FOUND);
    }
    if (payout.status === 'COMPLETED') return payout;
    if (!payout.borrowerRepaymentId || !payout.investmentId) {
      return this.updatePaymentStatus(payout.id, 'FAILED');
    }
    const repayment = await this.payments
      .findOne({ id: payout.borrowerRepaymentId, type: 'REPAYMENT' })
      .exec();
    if (!repayment || repayment.status !== 'COMPLETED') {
      return this.updatePaymentStatus(payout.id, 'PROCESSING');
    }
    return this.allocateForRepayment(repayment, payout.investmentId).then(
      async () =>
        (await this.payments.findOne({ id: payout.id }).exec()) ?? payout,
    );
  }

  async reconcileRepayment(repaymentId: string): Promise<Payment> {
    const repayment = await this.payments
      .findOne({ id: repaymentId, type: 'REPAYMENT' })
      .exec();
    if (
      !repayment ||
      repayment.externalReference?.startsWith('DEMO-SERVICING:')
    )
      throw new AppException(ErrorCode.FINANCIAL_MOVEMENT_NOT_FOUND);
    return this.allocateForRepayment(repayment);
  }

  async allocateForRepayment(
    repayment: Payment,
    onlyInvestmentId?: string,
    heldLoanLockKey?: string,
  ): Promise<Payment> {
    if (
      repayment.externalReference?.startsWith('DEMO-SERVICING:') ||
      repayment.type !== 'REPAYMENT' ||
      repayment.status !== 'COMPLETED' ||
      !repayment.loanId
    )
      return repayment;
    await this.recordLoanRepaymentEvidence(repayment);
    if (repayment.allocationStatus === 'COMPLETED') return repayment;
    if (heldLoanLockKey) {
      const loan = await this.loans
        .findOne({
          id: repayment.loanId,
          repaymentOperationKey: heldLoanLockKey,
        })
        .exec();
      if (!loan) throw new AppException(ErrorCode.REPAYMENT_IN_PROGRESS);
      return this.allocateUnderLoanLock(repayment, onlyInvestmentId);
    }
    const lockKey = `INVESTOR_ALLOCATION:${repayment.id}:${randomUUID()}`;
    const acquired = await this.loans
      .findOneAndUpdate(
        {
          id: repayment.loanId,
          $or: [
            { repaymentOperationKey: null },
            { repaymentOperationKey: { $exists: false } },
            {
              repaymentOperationKey: {
                $regex: `^INVESTOR_ALLOCATION:${repayment.id}:`,
              },
              repaymentOperationAt: { $lt: new Date(Date.now() - 120_000) },
            },
          ],
        },
        {
          $set: {
            repaymentOperationKey: lockKey,
            repaymentOperationAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!acquired) throw new AppException(ErrorCode.REPAYMENT_IN_PROGRESS);
    const heartbeat = setInterval(() => {
      void this.loans
        .updateOne(
          { id: repayment.loanId, repaymentOperationKey: lockKey },
          { $set: { repaymentOperationAt: new Date() } },
        )
        .exec()
        .catch(() => undefined);
    }, 30_000);
    heartbeat.unref?.();
    try {
      return await this.allocateUnderLoanLock(repayment, onlyInvestmentId);
    } finally {
      clearInterval(heartbeat);
      await this.loans
        .updateOne(
          { id: repayment.loanId, repaymentOperationKey: lockKey },
          { $unset: { repaymentOperationKey: 1, repaymentOperationAt: 1 } },
        )
        .exec();
    }
  }

  private async allocateUnderLoanLock(
    repayment: Payment,
    onlyInvestmentId?: string,
  ): Promise<Payment> {
    if (
      repayment.type !== 'REPAYMENT' ||
      repayment.status !== 'COMPLETED' ||
      !repayment.loanId
    ) {
      return repayment;
    }
    if (repayment.allocationStatus === 'COMPLETED') {
      return repayment;
    }
    const persisted = await this.payments.findOne({ id: repayment.id }).exec();
    if (persisted?.allocationStatus === 'COMPLETED') return persisted;
    repayment.settlementAllocations =
      persisted?.settlementAllocations ?? repayment.settlementAllocations;

    const breakdown = this.readBreakdown(repayment);
    if (!breakdown || !repayment.fineractRepaymentTransactionId) {
      return this.updateAllocationStatus(
        repayment.id,
        'RECONCILIATION_REQUIRED',
      );
    }

    const loan = await this.loans.findOne({ id: repayment.loanId }).exec();
    if (!loan) {
      return this.updateAllocationStatus(
        repayment.id,
        'RECONCILIATION_REQUIRED',
      );
    }

    if (breakdown.principal + breakdown.interest === 0n) {
      return this.updateAllocationStatus(repayment.id, 'COMPLETED');
    }

    const investments = await this.investments
      .find({
        loanId: loan.id,
        ...(repayment.settlementAllocations
          ? {
              id: {
                $in: repayment.settlementAllocations.map(
                  (row) => row.investmentId,
                ),
              },
            }
          : { status: { $in: ['CONFIRMED', 'ACTIVE'] } }),
      })
      .sort({ id: 1 })
      .exec();
    const eligible = investments.filter((investment) => {
      if (repayment.settlementAllocations) {
        const amount = this.vnd(investment.amount);
        return amount !== null && amount > 0n;
      }
      const outstanding = outstandingOwnershipVnd(investment);
      return outstanding !== null && outstanding > 0n;
    });
    const totalInvestment = eligible.reduce(
      (total, investment) =>
        total +
        (repayment.settlementAllocations
          ? this.vnd(investment.amount)!
          : outstandingOwnershipVnd(investment)!),
      0n,
    );
    if (totalInvestment <= 0n) {
      return this.updateAllocationStatus(
        repayment.id,
        'RECONCILIATION_REQUIRED',
      );
    }
    if (breakdown.principal > totalInvestment) {
      return this.updateAllocationStatus(
        repayment.id,
        'RECONCILIATION_REQUIRED',
      );
    }

    const principalShares = repayment.settlementAllocations
      ? new Map(
          repayment.settlementAllocations.map((row) => [
            row.investmentId,
            BigInt(row.principal),
          ]),
        )
      : this.limitPrincipalShares(
          this.allocateByLargestRemainder(
            breakdown.principal,
            eligible,
            totalInvestment,
          ),
          eligible,
          breakdown.principal,
        );
    if (!principalShares) {
      return this.updateAllocationStatus(
        repayment.id,
        'RECONCILIATION_REQUIRED',
      );
    }
    const interestShares = repayment.settlementAllocations
      ? new Map(
          repayment.settlementAllocations.map((row) => [
            row.investmentId,
            BigInt(row.interest),
          ]),
        )
      : this.allocateByLargestRemainder(
          breakdown.interest,
          eligible,
          totalInvestment,
        );
    let rows: AllocationRow[] = eligible
      .map((investment) => ({
        interest: interestShares.get(investment.id) ?? 0n,
        investment,
        principal: principalShares.get(investment.id) ?? 0n,
      }))
      .filter(
        (row) => !onlyInvestmentId || row.investment.id === onlyInvestmentId,
      );

    if (repayment.repaymentMode === 'FULL_PAYOFF' && repayment.payoffQuoteId) {
      if (!repayment.settlementAllocations) {
        const owners = eligible.map((investment) => ({
          id: investment.id,
          outstanding: outstandingOwnershipVnd(investment) ?? -1n,
        }));
        if (
          owners.reduce((sum, owner) => sum + owner.outstanding, 0n) !==
            breakdown.principal ||
          owners.some((owner) => owner.outstanding < 0n)
        ) {
          return this.updateAllocationStatus(
            repayment.id,
            'RECONCILIATION_REQUIRED',
          );
        }
        const compensation = allocateEarlySettlementPool(
          BigInt(repayment.payoffSnapshot?.investorEarlySettlementPool ?? 0),
          owners,
        );
        const proposed = await Promise.all(
          eligible.map(async (investment) => ({
            investmentId: investment.id,
            beneficiaryInvestorId: investment.investorId,
            beneficiarySavingsAccountId:
              await this.snapshotBeneficiaryAccountId(investment),
            allocationVersion: 1,
            createdAt: new Date().toISOString(),
            principal: String(
              owners.find((owner) => owner.id === investment.id)!.outstanding,
            ),
            interest: String(interestShares.get(investment.id) ?? 0n),
            compensation: String(compensation.get(investment.id) ?? 0n),
          })),
        );
        await this.payments
          .updateOne(
            { id: repayment.id, settlementAllocations: null },
            { $set: { settlementAllocations: proposed } },
          )
          .exec();
        const saved = await this.payments.findOne({ id: repayment.id }).exec();
        repayment.settlementAllocations = saved?.settlementAllocations ?? null;
      }
      if (
        !repayment.settlementAllocations ||
        repayment.settlementAllocations.length !== eligible.length
      ) {
        return this.updateAllocationStatus(
          repayment.id,
          'RECONCILIATION_REQUIRED',
        );
      }
      rows = repayment.settlementAllocations.map((row) => ({
        investment: eligible.find((item) => item.id === row.investmentId)!,
        principal: BigInt(row.principal),
        interest: BigInt(row.interest),
        compensation: BigInt(row.compensation),
      }));
      for (const row of rows) {
        principalShares.set(row.investment.id, row.principal);
        interestShares.set(row.investment.id, row.interest);
      }
      rows = rows.filter(
        (row) => !onlyInvestmentId || row.investment.id === onlyInvestmentId,
      );
    } else if (!repayment.settlementAllocations) {
      // Freeze each installment's owner/principal/interest split before any
      // external payouts. Retries must not recalculate weights after an earlier
      // investor has already received principal.
      const proposed = await Promise.all(
        eligible.map(async (investment) => ({
          investmentId: investment.id,
          beneficiaryInvestorId: investment.investorId,
          beneficiarySavingsAccountId:
            await this.snapshotBeneficiaryAccountId(investment),
          allocationVersion: 1,
          createdAt: new Date().toISOString(),
          principal: String(principalShares.get(investment.id) ?? 0n),
          interest: String(interestShares.get(investment.id) ?? 0n),
          compensation: '0',
        })),
      );
      await this.payments
        .updateOne(
          { id: repayment.id, settlementAllocations: null },
          { $set: { settlementAllocations: proposed } },
        )
        .exec();
      const saved = await this.payments.findOne({ id: repayment.id }).exec();
      repayment.settlementAllocations = saved?.settlementAllocations ?? null;
      if (
        !repayment.settlementAllocations ||
        repayment.settlementAllocations.length !== eligible.length
      ) {
        return this.updateAllocationStatus(
          repayment.id,
          'RECONCILIATION_REQUIRED',
        );
      }
      rows = repayment.settlementAllocations
        .map((row) => ({
          investment: eligible.find((item) => item.id === row.investmentId)!,
          principal: BigInt(row.principal),
          interest: BigInt(row.interest),
          compensation: BigInt(row.compensation),
        }))
        .filter(
          (row) => !onlyInvestmentId || row.investment.id === onlyInvestmentId,
        );
    }

    for (const row of rows) {
      if (row.principal + row.interest + (row.compensation ?? 0n) === 0n)
        continue;
      try {
        const payout = await this.settleInvestorReturn(
          repayment,
          loan,
          row.investment,
          row.principal,
          row.interest,
          row.compensation ?? 0n,
        );
        if (
          payout.status === 'COMPLETED' &&
          payout.allocationStatus === 'COMPLETED'
        ) {
          await this.recordInvestorAllocationEvidence(repayment, loan, row);
        }
      } catch (error: unknown) {
        const movementStatus = await this.returnMovementStatus(
          repayment,
          row.investment,
        );
        if (
          movementStatus === 'COMPLETED' ||
          movementStatus === 'PROCESSING' ||
          (error instanceof AppException &&
            error.code === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION)
        ) {
          await this.markReturnPaymentStatus(
            repayment,
            row.investment,
            'PROCESSING',
          );
        } else {
          await this.markReturnPaymentStatus(
            repayment,
            row.investment,
            'FAILED',
          );
        }
      }
    }

    const payoutRows = eligible.filter((investment) => {
      const principal = principalShares.get(investment.id) ?? 0n;
      const interest = interestShares.get(investment.id) ?? 0n;
      const compensation = BigInt(
        repayment.settlementAllocations?.find(
          (row) => row.investmentId === investment.id,
        )?.compensation ?? 0,
      );
      return principal + interest + compensation > 0n;
    });
    const payoutPayments = payoutRows.length
      ? await this.payments
          .find({
            borrowerRepaymentId: repayment.id,
            investmentId: { $in: payoutRows.map((row) => row.id) },
            type: 'INVESTOR_RETURN',
          })
          .select('investmentId status')
          .lean()
          .exec()
      : [];
    const paymentByInvestment = new Map(
      payoutPayments.map((item) => [item.investmentId, item.status]),
    );
    let completed = 0;
    let failed = 0;
    let pending = 0;
    for (const investment of payoutRows) {
      const status = paymentByInvestment.get(investment.id);
      if (status === 'COMPLETED') completed += 1;
      else if (status === 'FAILED') failed += 1;
      else pending += 1;
    }
    const payoutRowCount = payoutRows.length;
    let platformPending = false;
    const platformShare = Number(
      repayment.payoffSnapshot?.platformEarlySettlementShare ?? 0,
    );
    if (platformShare > 0) {
      try {
        const platformKey = `EARLY_SETTLEMENT:${repayment.loanId}:${repayment.payoffQuoteId}:PLATFORM`;
        await this.financialMovements.createPending({
          amount: platformShare,
          currency: loan.currency ?? 'VND',
          fromSavingsAccountId: this.fineract.getSettlementSavingsAccountId(),
          fromUserId: null,
          toSavingsAccountId:
            this.fineract.getPlatformRevenueSavingsAccountId(),
          toUserId: null,
          idempotencyKey: platformKey,
          loanId: loan.id,
          type: 'EARLY_SETTLEMENT_FEE',
        });
        platformPending = !(await this.financialMovements.execute(platformKey))
          .completed;
      } catch {
        platformPending = true;
      }
    }
    const allocationStatus =
      pending > 0 || platformPending
        ? 'RECONCILIATION_REQUIRED'
        : failed > 0
          ? completed > 0
            ? 'PARTIAL'
            : 'FAILED'
          : completed === payoutRowCount
            ? 'COMPLETED'
            : 'RECONCILIATION_REQUIRED';
    return this.updateAllocationStatus(repayment.id, allocationStatus);
  }

  private async recordLoanRepaymentEvidence(repayment: Payment) {
    if (!this.blockchain || !repayment.loanId || !repayment.userId) return;
    try {
      const loan = await this.loans
        .findOne({ id: repayment.loanId })
        .select('id currency')
        .lean()
        .exec();
      const amount = Math.round(Number(repayment.amount.toString()));
      if (!loan || !Number.isSafeInteger(amount) || amount <= 0) return;
      const paymentHash = createHash('sha256')
        .update(
          `${repayment.id}:${repayment.amount.toString()}:${repayment.fineractRepaymentTransactionId ?? ''}`,
        )
        .digest('hex');
      await this.blockchain.recordWorkflowEvent({
        aggregateType: 'LOAN',
        aggregateId: loan.id,
        eventType: 'LOAN_REPAYMENT_RECORDED',
        actorRole: 'BORROWER',
        actorId: repayment.userId,
        subjectId: repayment.userId,
        idempotencyKey: `repayment:${repayment.id}`,
        occurredAt: repayment.completedAt ?? repayment.updatedAt ?? new Date(),
        details: {
          repaymentId: repayment.id,
          amount: String(amount),
          currency: String(loan.currency ?? 'VND'),
          repaymentMode:
            repayment.repaymentMode === 'FULL_PAYOFF'
              ? 'FULL_PAYOFF'
              : 'INSTALLMENT',
          paymentHash,
        },
      });
    } catch {
      // A committed repayment remains successful even if ledger recording needs reconciliation.
    }
  }

  private async recordInvestorAllocationEvidence(
    repayment: Payment,
    loan: Loan,
    row: AllocationRow,
  ) {
    if (
      !this.blockchain ||
      row.principal + row.interest + (row.compensation ?? 0n) <= 0n
    )
      return;
    try {
      await this.blockchain.recordWorkflowEvent({
        aggregateType: 'LOAN',
        aggregateId: loan.id,
        eventType: 'INVESTOR_REPAYMENT_ALLOCATED',
        actorRole: 'INVESTOR',
        actorId: row.investment.investorId,
        subjectId: loan.borrowerId,
        idempotencyKey: `repayment-allocation:${repayment.id}:${row.investment.id}`,
        occurredAt: repayment.completedAt ?? repayment.updatedAt ?? new Date(),
        details: {
          investmentId: row.investment.id,
          repaymentId: repayment.id,
          principalAmount: String(row.principal),
          interestAmount: String(row.interest),
          compensationAmount: String(row.compensation ?? 0n),
          currency: String(loan.currency ?? 'VND'),
        },
      });
    } catch {
      // Keep payout success independent from optional audit evidence availability.
    }
  }

  private readBreakdown(repayment: Payment): RepaymentBreakdown | null {
    const principal = this.vnd(repayment.principalAmount);
    const interest = this.vnd(repayment.interestAmount);
    if (principal === null || interest === null) return null;
    return { interest, principal };
  }

  private vnd(value: unknown): bigint | null {
    if (value === null || value === undefined) return null;
    try {
      const scaled = decimalToScaledInteger(value as any, 2);
      if (scaled < 0n || scaled % 100n !== 0n) return null;
      return scaled / 100n;
    } catch {
      return null;
    }
  }

  private allocateByLargestRemainder(
    total: bigint,
    investments: Investment[],
    denominator: bigint,
  ): Map<string, bigint> {
    const shares = new Map<string, bigint>();
    const remainders = investments.map((investment) => {
      const amount = outstandingOwnershipVnd(investment)!;
      const numerator = total * amount;
      const base = numerator / denominator;
      shares.set(investment.id, base);
      return { id: investment.id, remainder: numerator % denominator };
    });
    let residual =
      total - [...shares.values()].reduce((sum, value) => sum + value, 0n);
    remainders.sort((a, b) =>
      b.remainder > a.remainder
        ? 1
        : b.remainder < a.remainder
          ? -1
          : a.id.localeCompare(b.id),
    );
    for (const item of remainders) {
      if (residual <= 0n) break;
      shares.set(item.id, shares.get(item.id)! + 1n);
      residual -= 1n;
    }
    return shares;
  }

  private limitPrincipalShares(
    shares: Map<string, bigint>,
    investments: Investment[],
    total: bigint,
  ): Map<string, bigint> | null {
    const capacities = new Map<string, bigint>();
    let totalCapacity = 0n;
    for (const investment of investments) {
      const capacity = outstandingOwnershipVnd(investment);
      if (capacity === null) return null;
      capacities.set(investment.id, capacity);
      totalCapacity += capacity;
    }
    if (totalCapacity < total) return null;

    let overflow = 0n;
    for (const investment of investments) {
      const current = shares.get(investment.id) ?? 0n;
      const capacity = capacities.get(investment.id)!;
      if (current > capacity) {
        shares.set(investment.id, capacity);
        overflow += current - capacity;
      }
    }
    if (overflow === 0n) return shares;

    for (const investment of investments
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))) {
      if (overflow <= 0n) break;
      const current = shares.get(investment.id) ?? 0n;
      const capacity = capacities.get(investment.id)!;
      const room = capacity - current;
      if (room <= 0n) continue;
      const moved = room < overflow ? room : overflow;
      shares.set(investment.id, current + moved);
      overflow -= moved;
    }
    return overflow === 0n ? shares : null;
  }

  private async settleInvestorReturn(
    repayment: Payment,
    loan: Loan,
    investment: Investment,
    principal: bigint,
    interest: bigint,
    compensation = 0n,
  ) {
    const fineractTransactionId = repayment.fineractRepaymentTransactionId!;
    const idempotencyKey = `repayment:${fineractTransactionId}:investment:${investment.id}`;
    let payment = await this.payments.findOne({ idempotencyKey }).exec();
    if (payment?.status === 'COMPLETED') return payment;
    const payoutPrincipal = this.vnd(payment?.principalAmount) ?? principal;
    const payoutInterest = this.vnd(payment?.interestAmount) ?? interest;
    const payoutCompensation = payment
      ? (this.vnd(payment.earlySettlementFeeAmount) ?? compensation)
      : compensation;
    const snapshot = repayment.settlementAllocations?.find(
      (row) => row.investmentId === investment.id,
    );
    const beneficiaryId =
      payment?.userId ??
      snapshot?.beneficiaryInvestorId ??
      investment.investorId;
    const beneficiaryAccountId =
      payment?.destinationInvestorSavingsAccountId ??
      snapshot?.beneficiarySavingsAccountId;
    if (
      (payment && payment.userId !== investment.investorId) ||
      (snapshot?.beneficiaryInvestorId &&
        snapshot.beneficiaryInvestorId !== beneficiaryId)
    ) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }
    const historical =
      Boolean(payment?.userId && payment.destinationInvestorSavingsAccountId) ||
      Boolean(
        snapshot?.beneficiaryInvestorId &&
        snapshot.beneficiarySavingsAccountId &&
        snapshot.allocationVersion,
      );
    const destination = beneficiaryAccountId
      ? await this.fineract.getSavingsAccount(beneficiaryAccountId)
      : await this.destinationAccount(investment, payment);
    if (!destination)
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    const total = payoutPrincipal + payoutInterest + payoutCompensation;
    const currentInvestment = await this.investments
      .findOne({
        id: investment.id,
        investorId: beneficiaryId,
        status: {
          $in: historical
            ? ['CONFIRMED', 'ACTIVE', 'COMPLETED', 'TRANSFERRED']
            : repayment.payoffQuoteId
              ? ['CONFIRMED', 'ACTIVE', 'COMPLETED']
              : ['CONFIRMED', 'ACTIVE'],
        },
      })
      .exec();
    if (!currentInvestment) {
      throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID);
    }
    const investedPrincipal = this.vnd(currentInvestment.amount);
    const currentOwnership = outstandingOwnershipVnd(currentInvestment);
    if (
      investedPrincipal === null ||
      currentOwnership === null ||
      (!currentInvestment.earlySettlementAppliedKeys?.includes(
        idempotencyKey,
      ) &&
        payoutPrincipal > currentOwnership)
    ) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }
    const movement = await this.financialMovements.createPending({
      amount: Number(total),
      currency: loan.currency ?? 'VND',
      fromSavingsAccountId: this.fineract.getSettlementSavingsAccountId(),
      fromUserId: null,
      idempotencyKey,
      investmentId: investment.id,
      loanId: loan.id,
      toSavingsAccountId: destination.id,
      toUserId: beneficiaryId,
      type: 'INVESTOR_RETURN',
    });

    if (!payment) {
      const paymentData = {
        allocationStatus: 'PENDING',
        amount: toDecimal128(Number(total)),
        borrowerRepaymentId: repayment.id,
        destinationInvestorSavingsAccountId: destination.id,
        externalReference: idempotencyKey,
        feeAmount: toDecimal128(0),
        fineractRepaymentTransactionId: fineractTransactionId,
        financialMovementId: movement.id,
        idempotencyKey,
        interestAmount: toDecimal128(Number(payoutInterest)),
        earlySettlementFeeAmount: toDecimal128(Number(payoutCompensation)),
        investmentId: investment.id,
        loanId: loan.id,
        penaltyAmount: toDecimal128(0),
        principalAmount: toDecimal128(Number(payoutPrincipal)),
        providerTransactionId: null,
        sourceSettlementAccountId:
          this.fineract.getSettlementSavingsAccountId(),
        status: 'PENDING' as const,
        type: 'INVESTOR_RETURN' as const,
        userId: beneficiaryId,
      };
      try {
        payment = await this.payments.create(paymentData);
      } catch (error: unknown) {
        if ((error as { code?: number }).code !== 11000) throw error;
        payment = await this.payments.findOne({ idempotencyKey }).exec();
      }
    } else {
      await this.payments
        .updateOne(
          { idempotencyKey },
          {
            $set: {
              destinationInvestorSavingsAccountId: destination.id,
              financialMovementId: movement.id,
            },
          },
        )
        .exec();
      payment = await this.payments.findOne({ idempotencyKey }).exec();
    }
    if (!payment) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);

    const transfer = await this.financialMovements.execute(idempotencyKey);
    if (!transfer.completed) {
      throw new AppException(
        ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
      );
    }

    return this.transactions.runInTransaction(async (session) => {
      const currentPayment = await this.payments
        .findOne({ idempotencyKey })
        .session(session)
        .exec();
      if (!currentPayment) {
        throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
      }
      if (currentPayment.status === 'COMPLETED') return currentPayment;
      if (repayment.payoffQuoteId) {
        await this.applyEarlySettlementAccounting(
          investment.id,
          idempotencyKey,
          payoutPrincipal,
          payoutInterest,
          payoutCompensation,
          session,
        );
        currentPayment.providerTransactionId =
          transfer.movement.providerReference ??
          transfer.movement.fineractTransactionId ??
          null;
        currentPayment.financialMovementId = transfer.movement.id;
        currentPayment.status = 'COMPLETED';
        currentPayment.completedAt = currentPayment.completedAt ?? new Date();
        currentPayment.allocationStatus = 'COMPLETED';
        currentPayment.allocationCompletedAt =
          currentPayment.allocationCompletedAt ?? new Date();
        await currentPayment.save({ session });
        return currentPayment;
      }

      const currentInvestment = await this.investments
        .findOne({
          id: investment.id,
          investorId: beneficiaryId,
          status: {
            $in: historical
              ? ['CONFIRMED', 'ACTIVE', 'COMPLETED', 'TRANSFERRED']
              : ['CONFIRMED', 'ACTIVE'],
          },
        })
        .session(session)
        .exec();
      if (!currentInvestment) {
        throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID);
      }

      const previousPrincipal =
        this.vnd(currentInvestment.principalReturned) ?? 0n;
      const investedPrincipal = this.vnd(currentInvestment.amount) ?? 0n;
      const nextPrincipal = previousPrincipal + payoutPrincipal;
      const maxPrincipal =
        investedPrincipal -
        (this.vnd(currentInvestment.refundedAmount) ?? 0n) -
        (this.vnd(currentInvestment.transferredPrincipal) ?? 0n);
      if (nextPrincipal > maxPrincipal) {
        throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
      }
      const previousInterest =
        this.vnd(currentInvestment.interestReceived) ?? 0n;
      const previousTotal = this.vnd(currentInvestment.totalReceived) ?? 0n;
      currentInvestment.principalReturned = toDecimal128(Number(nextPrincipal));
      currentInvestment.interestReceived = toDecimal128(
        Number(previousInterest + payoutInterest),
      );
      currentInvestment.totalReceived = toDecimal128(
        Number(
          previousTotal + payoutPrincipal + payoutInterest + payoutCompensation,
        ),
      );
      currentInvestment.earlySettlementCompensationReceived = toDecimal128(
        Number(
          (this.vnd(currentInvestment.earlySettlementCompensationReceived) ??
            0n) + payoutCompensation,
        ),
      );
      if (loan.status === 'COMPLETED' && nextPrincipal >= maxPrincipal) {
        currentInvestment.status = 'COMPLETED';
      }
      await currentInvestment.save({ session });

      if (currentInvestment.autoInvestConfigId && this.autoInvestConfigs) {
        const config = await this.autoInvestConfigs
          .findOne({ id: currentInvestment.autoInvestConfigId })
          .session(session)
          .exec();
        if (config) {
          const activePrincipal = this.vnd(config.activePrincipal) ?? 0n;
          const reservedAmount = this.vnd(config.reservedAmount) ?? 0n;
          const totalBudget = this.vnd(config.totalBudget) ?? 0n;
          const eligibleAmount = this.vnd(config.eligibleAmount) ?? 0n;
          const next = calculateAutoInvestRepaymentCounters({
            activePrincipal,
            // Repayments follow the investor's current preference. Historical
            // mandate versions remain audit evidence, not runtime policy.
            autoReinvest: config.autoReinvest,
            eligibleAmount,
            interestReturned: payoutInterest + payoutCompensation,
            principalReturned: payoutPrincipal,
            reservedAmount,
            totalBudget,
          });
          config.activePrincipal = toDecimal128(Number(next.activePrincipal));
          config.eligibleAmount = toDecimal128(Number(next.eligibleAmount));
          await config.save({ session });
        }
      }

      currentPayment.providerTransactionId =
        transfer.movement.providerReference ??
        transfer.movement.fineractTransactionId ??
        null;
      currentPayment.financialMovementId = transfer.movement.id;
      currentPayment.status = 'COMPLETED';
      currentPayment.completedAt = currentPayment.completedAt ?? new Date();
      currentPayment.allocationStatus = 'COMPLETED';
      currentPayment.allocationCompletedAt =
        currentPayment.allocationCompletedAt ?? new Date();
      await currentPayment.save({ session });
      return currentPayment;
    });
  }

  /** Atomic accounting markers also protect development Mongo without transactions. */
  private async applyEarlySettlementAccounting(
    investmentId: string,
    key: string,
    principal: bigint,
    interest: bigint,
    compensation: bigint,
    session: import('mongoose').ClientSession,
  ) {
    const investment = await this.investments
      .findOne({ id: investmentId })
      .session(session)
      .exec();
    if (!investment) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
    if (!investment.earlySettlementAppliedKeys?.includes(key)) {
      const previous = this.vnd(investment.principalReturned) ?? 0n;
      const outstanding = outstandingOwnershipCents(investment);
      if (
        outstanding < BigInt(principal) * 100n ||
        !['ACTIVE', 'CONFIRMED'].includes(investment.status)
      ) {
        throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
      }
      const result = await this.investments
        .updateOne(
          {
            id: investmentId,
            principalReturned: investment.principalReturned,
            earlySettlementAppliedKeys: { $ne: key },
          },
          {
            $set: {
              principalReturned: toDecimal128(Number(previous + principal)),
              interestReceived: toDecimal128(
                Number(
                  (this.vnd(investment.interestReceived) ?? 0n) + interest,
                ),
              ),
              earlySettlementCompensationReceived: toDecimal128(
                Number(
                  (this.vnd(investment.earlySettlementCompensationReceived) ??
                    0n) + compensation,
                ),
              ),
              totalReceived: toDecimal128(
                Number(
                  (this.vnd(investment.totalReceived) ?? 0n) +
                    principal +
                    interest +
                    compensation,
                ),
              ),
              status:
                outstanding === BigInt(principal) * 100n
                  ? 'COMPLETED'
                  : investment.status,
            },
            $addToSet: { earlySettlementAppliedKeys: key },
          },
          { session },
        )
        .exec();
      if (!result.modifiedCount) {
        const concurrent = await this.investments
          .findOne({ id: investmentId })
          .session(session)
          .exec();
        if (!concurrent?.earlySettlementAppliedKeys?.includes(key)) {
          throw new AppException(
            ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
          );
        }
      }
    }
    if (investment.autoInvestConfigId && this.autoInvestConfigs) {
      const config = await this.autoInvestConfigs
        .findOne({ id: investment.autoInvestConfigId })
        .session(session)
        .exec();
      if (config && !config.earlySettlementAppliedKeys?.includes(key)) {
        const next = calculateAutoInvestRepaymentCounters({
          activePrincipal: this.vnd(config.activePrincipal) ?? 0n,
          autoReinvest: config.autoReinvest,
          eligibleAmount: this.vnd(config.eligibleAmount) ?? 0n,
          interestReturned: interest + compensation,
          principalReturned: principal,
          reservedAmount: this.vnd(config.reservedAmount) ?? 0n,
          totalBudget: this.vnd(config.totalBudget) ?? 0n,
        });
        const result = await this.autoInvestConfigs
          .updateOne(
            {
              id: config.id,
              activePrincipal: config.activePrincipal,
              eligibleAmount: config.eligibleAmount,
              reservedAmount: config.reservedAmount,
              totalBudget: config.totalBudget,
              autoReinvest: config.autoReinvest,
              earlySettlementAppliedKeys: { $ne: key },
            },
            {
              $set: {
                activePrincipal: toDecimal128(Number(next.activePrincipal)),
                eligibleAmount: toDecimal128(Number(next.eligibleAmount)),
              },
              $addToSet: { earlySettlementAppliedKeys: key },
            },
            { session },
          )
          .exec();
        if (!result.modifiedCount) {
          const concurrent = await this.autoInvestConfigs
            .findOne({ id: config.id })
            .session(session)
            .exec();
          if (!concurrent?.earlySettlementAppliedKeys?.includes(key))
            throw new AppException(
              ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
            );
        }
      }
    }
  }

  private async snapshotBeneficiaryAccountId(investment: Investment) {
    if (investment.sourceSavingsAccountId)
      return investment.sourceSavingsAccountId;
    const account = await this.banking.getDefaultBankAccount(
      investment.investorId,
    );
    if (!account?.id)
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    return account.id;
  }

  private async destinationAccount(
    investment: Investment,
    existing: Payment | null,
  ) {
    const preferred =
      existing?.destinationInvestorSavingsAccountId ??
      investment.sourceSavingsAccountId;
    if (preferred) {
      const account = await this.fineract
        .getSavingsAccount(preferred)
        .catch(() => null);
      if (account) return account;
    }
    return this.banking.getDefaultBankAccount(investment.investorId);
  }

  private async returnMovementStatus(
    repayment: Payment,
    investment: Investment,
  ): Promise<string | null> {
    if (!repayment.fineractRepaymentTransactionId) return null;
    const key = `repayment:${repayment.fineractRepaymentTransactionId}:investment:${investment.id}`;
    return (await this.financialMovements.get(key))?.status ?? null;
  }

  private async markReturnPaymentStatus(
    repayment: Payment,
    investment: Investment,
    status: 'PROCESSING' | 'FAILED',
  ) {
    if (!repayment.fineractRepaymentTransactionId) return;
    const idempotencyKey =
      'repayment:' +
      repayment.fineractRepaymentTransactionId +
      ':investment:' +
      investment.id;
    await this.payments
      .updateOne(
        { idempotencyKey, status: { $ne: 'COMPLETED' } },
        {
          $set: {
            allocationStatus:
              status === 'FAILED' ? 'FAILED' : 'RECONCILIATION_REQUIRED',
            status,
          },
        },
      )
      .exec();
  }

  private async updateAllocationStatus(
    paymentId: string,
    status: string,
  ): Promise<Payment> {
    const completed = status === 'COMPLETED' ? new Date() : null;
    await this.payments
      .updateOne(
        {
          id: paymentId,
          ...(status === 'COMPLETED'
            ? {}
            : { allocationStatus: { $ne: 'COMPLETED' } }),
        },
        {
          $set: {
            allocationCompletedAt: completed,
            allocationStatus: status,
          },
        },
      )
      .exec();
    return (await this.payments.findOne({ id: paymentId }).exec()) as Payment;
  }

  private async updatePaymentStatus(
    paymentId: string,
    status: 'PROCESSING' | 'FAILED',
  ): Promise<Payment> {
    await this.payments
      .updateOne(
        { id: paymentId },
        {
          $set: {
            allocationStatus:
              status === 'FAILED' ? 'FAILED' : 'RECONCILIATION_REQUIRED',
            status,
          },
        },
      )
      .exec();
    return (await this.payments.findOne({ id: paymentId }).exec()) as Payment;
  }
}
