import { Injectable, Optional } from '@nestjs/common';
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

type AllocationRow = {
  investment: Investment;
  principal: bigint;
  interest: bigint;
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
  ) {}

  async retryInvestorReturn(paymentId: string): Promise<Payment> {
    const payout = await this.payments
      .findOne({ id: paymentId, type: 'INVESTOR_RETURN' })
      .exec();
    if (!payout) throw new AppException(ErrorCode.FINANCIAL_MOVEMENT_NOT_FOUND);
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
    if (!repayment)
      throw new AppException(ErrorCode.FINANCIAL_MOVEMENT_NOT_FOUND);
    return this.allocateForRepayment(repayment);
  }

  async allocateForRepayment(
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
        status: { $in: ['CONFIRMED', 'ACTIVE'] },
      })
      .sort({ id: 1 })
      .exec();
    const eligible = investments.filter((investment) => {
      const amount = this.vnd(investment.amount);
      return amount !== null && amount > 0n;
    });
    const totalInvestment = eligible.reduce(
      (total, investment) => total + this.vnd(investment.amount)!,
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

    const calculatedPrincipalShares = this.allocateByLargestRemainder(
      breakdown.principal,
      eligible,
      totalInvestment,
    );
    const principalShares = this.limitPrincipalShares(
      calculatedPrincipalShares,
      eligible,
      breakdown.principal,
    );
    if (!principalShares) {
      return this.updateAllocationStatus(
        repayment.id,
        'RECONCILIATION_REQUIRED',
      );
    }
    const interestShares = this.allocateByLargestRemainder(
      breakdown.interest,
      eligible,
      totalInvestment,
    );
    const rows: AllocationRow[] = eligible
      .map((investment) => ({
        interest: interestShares.get(investment.id) ?? 0n,
        investment,
        principal: principalShares.get(investment.id) ?? 0n,
      }))
      .filter(
        (row) => !onlyInvestmentId || row.investment.id === onlyInvestmentId,
      );

    for (const row of rows) {
      if (row.principal + row.interest === 0n) continue;
      try {
        await this.settleInvestorReturn(
          repayment,
          loan,
          row.investment,
          row.principal,
          row.interest,
        );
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
      return principal + interest > 0n;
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
    const allocationStatus =
      pending > 0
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
      const amount = this.vnd(investment.amount)!;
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
      const invested = this.vnd(investment.amount);
      const returned = this.vnd(investment.principalReturned) ?? 0n;
      if (invested === null || returned < 0n || returned > invested)
        return null;
      const capacity = invested - returned;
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
  ) {
    const fineractTransactionId = repayment.fineractRepaymentTransactionId!;
    const idempotencyKey = `repayment:${fineractTransactionId}:investment:${investment.id}`;
    let payment = await this.payments.findOne({ idempotencyKey }).exec();
    if (payment?.status === 'COMPLETED') return payment;
    const payoutPrincipal = this.vnd(payment?.principalAmount) ?? principal;
    const payoutInterest = this.vnd(payment?.interestAmount) ?? interest;

    const destination = await this.destinationAccount(investment, payment);
    if (!destination)
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    const total = payoutPrincipal + payoutInterest;
    const currentInvestment = await this.investments
      .findOne({ id: investment.id, status: { $in: ['CONFIRMED', 'ACTIVE'] } })
      .exec();
    if (!currentInvestment) {
      throw new AppException(ErrorCode.INVESTMENT_STATE_INVALID);
    }
    const currentPrincipal =
      this.vnd(currentInvestment.principalReturned) ?? 0n;
    const investedPrincipal = this.vnd(currentInvestment.amount);
    if (
      investedPrincipal === null ||
      currentPrincipal + payoutPrincipal > investedPrincipal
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
      toUserId: investment.investorId,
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
        investmentId: investment.id,
        loanId: loan.id,
        penaltyAmount: toDecimal128(0),
        principalAmount: toDecimal128(Number(payoutPrincipal)),
        providerTransactionId: null,
        sourceSettlementAccountId:
          this.fineract.getSettlementSavingsAccountId(),
        status: 'PENDING' as const,
        type: 'INVESTOR_RETURN' as const,
        userId: investment.investorId,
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

      const currentInvestment = await this.investments
        .findOne({
          id: investment.id,
          status: { $in: ['CONFIRMED', 'ACTIVE'] },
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
      if (nextPrincipal > investedPrincipal) {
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
        Number(previousTotal + payoutPrincipal + payoutInterest),
      );
      if (
        ['REPAID', 'SETTLED'].includes(loan.status) &&
        nextPrincipal >= investedPrincipal
      ) {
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
            interestReturned: payoutInterest,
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
        { idempotencyKey },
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
        { id: paymentId },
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
