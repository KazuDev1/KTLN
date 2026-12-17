import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { decimalToSafeNumber, toDecimal128 } from '@common/utils/decimal.util';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { BankingService } from '@modules/banking/banking.service';
import { InvestmentService } from '@modules/investment/investment.service';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { AutoInvestConfig } from './schemas/auto-invest-config.schema';
import { AutoInvestExecution } from './schemas/auto-invest-execution.schema';

export const AUTO_INVEST_UNIT_AMOUNT = 100_000;

type EligibleConfig = {
  capacity: number;
  config: AutoInvestConfig;
};

type PlannedAllocation = EligibleConfig & {
  amount: number;
};

@Injectable()
export class AutoInvestMatchingService {
  constructor(
    @InjectModel(AutoInvestConfig.name)
    private readonly configs: Model<AutoInvestConfig>,
    @InjectModel(AutoInvestExecution.name)
    private readonly executions: Model<AutoInvestExecution>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Investment.name)
    private readonly investmentModel: Model<Investment>,
    private readonly investments: InvestmentService,
    @Optional() private readonly banking?: BankingService,
  ) {}

  async matchLoan(loanId: string) {
    const now = new Date();
    const loan = await this.loans
      .findOne({
        id: loanId,
        status: 'FUNDING',
        fundingStartedAt: { $ne: null },
        fundingExpiresAt: { $gt: now },
        currentApplicationContractId: { $ne: null },
      })
      .exec();
    if (!loan) return [];
    const riskLevel = loan.aiRiskLevel;
    if (!riskLevel || !['LOW', 'MEDIUM', 'HIGH'].includes(riskLevel)) return [];

    const configs = await this.configs
      .find({ status: 'ACTIVE' })
      .sort({ lastMatchedAt: 1, createdAt: 1, id: 1 })
      .exec();
    const eligible: EligibleConfig[] = [];
    for (const config of configs) {
      if (config.investorId === loan.borrowerId) continue;
      if (!this.matchesCriteria(config, loan, riskLevel)) continue;
      if (await this.hasUnresolvedExecution(config.id, loan.id)) continue;
      const capacity = await this.availableCapacity(config, loan);
      if (capacity >= AUTO_INVEST_UNIT_AMOUNT) {
        eligible.push({ capacity, config });
      }
    }

    const allocations = this.planAllocations(loan, eligible);
    if (allocations.length === 0) return [];

    const batchId = `autobatch:${loan.id}:${randomUUID()}`;
    const results: AutoInvestExecution[] = [];
    for (const allocation of allocations) {
      const result = await this.reserveAndInvest(
        allocation,
        loan,
        batchId,
      ).catch(() => null);
      if (result) results.push(result);
    }
    return results;
  }

  private matchesCriteria(
    config: AutoInvestConfig,
    loan: Loan,
    riskLevel: string,
  ) {
    if (!config.loanProductIds.includes(loan.loanProductId)) return false;
    if (!config.riskLevels.includes(riskLevel as 'LOW' | 'MEDIUM' | 'HIGH'))
      return false;
    if (
      decimalToSafeNumber(config.minInterestRate) >
      decimalToSafeNumber(loan.annualInterestRate)
    )
      return false;
    if (
      decimalToSafeNumber(config.maxInterestRate) <
      decimalToSafeNumber(loan.annualInterestRate)
    )
      return false;
    return config.termRanges.some(
      (range) =>
        range.minMonths <= loan.termMonths &&
        range.maxMonths >= loan.termMonths,
    );
  }

  private async hasUnresolvedExecution(configId: string, loanId: string) {
    const unresolved = await this.executions
      .findOne({
        configId,
        loanId,
        status: { $in: ['PROCESSING', 'RECONCILIATION_REQUIRED'] },
      })
      .exec();
    return Boolean(unresolved);
  }

  private async availableCapacity(config: AutoInvestConfig, loan: Loan) {
    const remainingBudget =
      decimalToSafeNumber(config.totalBudget) -
      decimalToSafeNumber(config.activePrincipal) -
      decimalToSafeNumber(config.reservedAmount);
    if (remainingBudget < AUTO_INVEST_UNIT_AMOUNT) return 0;

    let walletCap = Number.POSITIVE_INFINITY;
    if (this.banking) {
      const { accounts } = await this.banking
        .listAccounts(config.investorId)
        .catch(() => ({ accounts: [] }));
      const sourceAccount = config.sourceSavingsAccountId
        ? accounts.find(
            (account) => account.id === config.sourceSavingsAccountId,
          )
        : (accounts.find((account) => account.isDefault) ?? accounts[0]);
      if (!sourceAccount || sourceAccount.status.toUpperCase() !== 'ACTIVE') {
        return 0;
      }
      walletCap =
        Math.floor(
          Math.max(0, sourceAccount.availableBalance ?? 0) /
            AUTO_INVEST_UNIT_AMOUNT,
        ) * AUTO_INVEST_UNIT_AMOUNT;
      if (walletCap < AUTO_INVEST_UNIT_AMOUNT) return 0;
    }

    const borrowerInvestments = await this.investmentModel
      .find({
        borrowerId: loan.borrowerId,
        investorId: config.investorId,
        status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED'] },
      })
      .select('amount loanId principalReturned transferredPrincipal')
      .lean()
      .exec();
    const outstandingOf = (investment: {
      amount: unknown;
      principalReturned?: unknown;
      transferredPrincipal?: unknown;
    }) =>
      Math.max(
        0,
        decimalToSafeNumber(investment.amount as any) -
          decimalToSafeNumber(
            (investment.principalReturned ?? toDecimal128(0)) as any,
          ) -
          decimalToSafeNumber(
            (investment.transferredPrincipal ?? toDecimal128(0)) as any,
          ),
      );
    const borrowerExposure = borrowerInvestments.reduce(
      (sum, investment) => sum + outstandingOf(investment),
      0,
    );
    const loanExposure = borrowerInvestments
      .filter((investment) => investment.loanId === loan.id)
      .reduce((sum, investment) => sum + outstandingOf(investment), 0);
    return Math.max(
      0,
      Math.min(
        decimalToSafeNumber(config.perLoanAmount) - loanExposure,
        decimalToSafeNumber(config.perBorrowerLimit) - borrowerExposure,
        remainingBudget,
        walletCap,
      ),
    );
  }

  private planAllocations(
    loan: Loan,
    eligible: EligibleConfig[],
  ): PlannedAllocation[] {
    let loanRemaining =
      decimalToSafeNumber(loan.amount) -
      decimalToSafeNumber(loan.fundedAmount) -
      decimalToSafeNumber(loan.reservedFundingAmount ?? toDecimal128(0));
    const amounts = new Map<string, number>();

    while (loanRemaining >= AUTO_INVEST_UNIT_AMOUNT) {
      let allocatedInRound = false;
      for (const candidate of eligible) {
        if (
          loanRemaining < AUTO_INVEST_UNIT_AMOUNT ||
          candidate.capacity < AUTO_INVEST_UNIT_AMOUNT
        )
          continue;
        amounts.set(
          candidate.config.id,
          (amounts.get(candidate.config.id) ?? 0) + AUTO_INVEST_UNIT_AMOUNT,
        );
        candidate.capacity -= AUTO_INVEST_UNIT_AMOUNT;
        loanRemaining -= AUTO_INVEST_UNIT_AMOUNT;
        allocatedInRound = true;
      }
      if (!allocatedInRound) break;
    }

    return eligible
      .map((candidate) => ({
        ...candidate,
        amount: amounts.get(candidate.config.id) ?? 0,
      }))
      .filter((allocation) => allocation.amount >= AUTO_INVEST_UNIT_AMOUNT);
  }

  private async reserveAndInvest(
    allocation: PlannedAllocation,
    loan: Loan,
    batchId: string,
  ) {
    const { amount, config } = allocation;
    const reserved = decimalToSafeNumber(config.reservedAmount);
    const amountDecimal = toDecimal128(amount);
    const claimed = await this.configs
      .findOneAndUpdate(
        {
          id: config.id,
          status: 'ACTIVE',
          activePrincipal: config.activePrincipal,
          reservedAmount: config.reservedAmount,
          totalBudget: config.totalBudget,
          currentConfigVersionId: config.currentConfigVersionId,
          $expr: {
            $lte: [
              { $add: ['$activePrincipal', '$reservedAmount', amountDecimal] },
              '$totalBudget',
            ],
          },
        },
        {
          $set: {
            reservedAmount: toDecimal128(reserved + amount),
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!claimed) return null;

    const executionId = `autoexec:${batchId}:${config.id}`;
    let execution: AutoInvestExecution | null = null;
    let investmentCreated = false;
    try {
      execution = await this.executions.create({
        amount: toDecimal128(amount),
        batchId,
        borrowerId: loan.borrowerId,
        configId: config.id,
        configVersion: config.configVersion,
        configVersionId: config.currentConfigVersionId ?? null,
        criteriaSnapshot: {
          allocationMethod: 'FIXED_ORDER_ROUND_ROBIN',
          unitAmount: AUTO_INVEST_UNIT_AMOUNT,
          unitCount: amount / AUTO_INVEST_UNIT_AMOUNT,
        },
        idempotencyKey: executionId,
        investorId: config.investorId,
        loanId: loan.id,
        status: 'PROCESSING',
        unitAmount: toDecimal128(AUTO_INVEST_UNIT_AMOUNT),
        unitCount: amount / AUTO_INVEST_UNIT_AMOUNT,
      });
      const investment = await this.investments.create(
        config.investorId,
        loan.id,
        {
          amount,
          authorizationMethod: 'AUTO_INVEST_MANDATE',
          autoInvestConfigId: config.id,
          autoInvestExecutionId: execution.id,
          idempotencyKey: executionId,
          mandateId: config.mandateCode,
          origin: 'AUTO_INVEST',
          sourceSavingsAccountId: config.sourceSavingsAccountId ?? undefined,
        },
      );
      investmentCreated = true;
      const matchedAt = new Date();
      await Promise.all([
        this.executions
          .updateOne(
            { id: execution.id },
            { $set: { investmentId: investment.id, status: 'COMPLETED' } },
          )
          .exec(),
        this.configs
          .updateOne(
            { id: config.id },
            {
              $inc: {
                activePrincipal: toDecimal128(amount),
                reservedAmount: toDecimal128(-amount),
              },
              $set: { lastMatchedAt: matchedAt },
            },
          )
          .exec(),
      ]);
      return execution;
    } catch (error) {
      const reconciliationRequired =
        investmentCreated ||
        (error instanceof AppException &&
          error.code === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION);

      if (reconciliationRequired) {
        if (execution) {
          await this.executions
            .updateOne(
              { id: execution.id },
              {
                $set: {
                  failureCode: 'INVESTMENT_RECONCILIATION_REQUIRED',
                  status: 'RECONCILIATION_REQUIRED',
                },
              },
            )
            .exec()
            .catch(() => undefined);
        }
        throw error;
      }

      let rollbackFailed = false;
      try {
        await this.configs
          .updateOne(
            { id: config.id },
            {
              $inc: {
                reservedAmount: toDecimal128(-amount),
              },
            },
          )
          .exec();
      } catch {
        rollbackFailed = true;
      }

      if (execution) {
        await this.executions
          .updateOne(
            { id: execution.id },
            {
              $set: {
                failureCode: rollbackFailed
                  ? 'RESERVATION_ROLLBACK_FAILED'
                  : 'INVESTMENT_FAILED',
                status: rollbackFailed ? 'RECONCILIATION_REQUIRED' : 'FAILED',
              },
            },
          )
          .exec()
          .catch(() => undefined);
      }
      throw error;
    }
  }
}
