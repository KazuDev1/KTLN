import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { decimalToSafeNumber, toDecimal128 } from '@common/utils/decimal.util';
import { InvestmentService } from '@modules/investment/investment.service';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { AutoInvestConfig } from './schemas/auto-invest-config.schema';
import { AutoInvestExecution } from './schemas/auto-invest-execution.schema';

@Injectable()
export class AutoInvestMatchingService {
  constructor(
    @InjectModel(AutoInvestConfig.name) private readonly configs: Model<AutoInvestConfig>,
    @InjectModel(AutoInvestExecution.name) private readonly executions: Model<AutoInvestExecution>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Investment.name) private readonly investmentModel: Model<Investment>,
    private readonly investments: InvestmentService,
  ) {}

  async matchLoan(loanId: string) {
    const loan = await this.loans.findOne({ id: loanId, status: 'FUNDING' }).exec();
    if (!loan) return [];
    const riskLevel = loan.aiRiskLevel;
    if (!riskLevel || !['LOW', 'MEDIUM', 'HIGH'].includes(riskLevel)) return [];
    const configs = await this.configs.find({
      status: 'ACTIVE',
      loanProductIds: loan.loanProductId,
      riskLevels: riskLevel as 'LOW' | 'MEDIUM' | 'HIGH',
      minInterestRate: { $lte: loan.annualInterestRate },
      maxInterestRate: { $gte: loan.annualInterestRate },
      termRanges: { $elemMatch: { minMonths: { $lte: loan.termMonths }, maxMonths: { $gte: loan.termMonths } } },
    }).sort({ updatedAt: 1 }).exec();

    const results: AutoInvestExecution[] = [];
    for (const config of configs) {
      if (config.investorId === loan.borrowerId) continue;
      const result = await this.reserveAndInvest(config, loan).catch(() => null);
      if (result) results.push(result);
    }
    return results;
  }

  private async reserveAndInvest(config: AutoInvestConfig, loan: Loan) {
    const total = decimalToSafeNumber(config.totalBudget);
    const active = decimalToSafeNumber(config.activePrincipal);
    const reserved = decimalToSafeNumber(config.reservedAmount);
    const eligible = decimalToSafeNumber(config.eligibleAmount);
    const perLoan = decimalToSafeNumber(config.perLoanAmount);
    const borrowerInvestments = await this.investmentModel.find({
      autoInvestConfigId: config.id,
      borrowerId: loan.borrowerId,
      status: { $in: ['PENDING', 'CONFIRMED', 'ACTIVE'] },
    }).select('amount principalReturned').lean().exec();
    const borrowerExposure = borrowerInvestments.reduce(
      (sum, investment) =>
        sum + decimalToSafeNumber(investment.amount) -
        decimalToSafeNumber(investment.principalReturned ?? toDecimal128(0)),
      0,
    );
    const borrowerCapacity =
      decimalToSafeNumber(config.perBorrowerLimit) - borrowerExposure;
    const loanRemaining = decimalToSafeNumber(loan.amount) -
      decimalToSafeNumber(loan.fundedAmount) -
      decimalToSafeNumber(loan.reservedFundingAmount ?? toDecimal128(0));
    const amount = Math.min(
      perLoan,
      borrowerCapacity,
      eligible,
      total - active - reserved,
      loanRemaining,
    );
    if (amount < 100_000) return null;

    const executionId = `autoexec:${config.id}:${loan.id}`;
    const existing = await this.executions.findOne({ idempotencyKey: executionId }).exec();
    if (existing) return existing;

    const claimed = await this.configs.findOneAndUpdate(
      {
        id: config.id,
        status: 'ACTIVE',
        activePrincipal: config.activePrincipal,
        eligibleAmount: config.eligibleAmount,
        reservedAmount: config.reservedAmount,
      },
      {
        $set: {
          eligibleAmount: toDecimal128(eligible - amount),
          reservedAmount: toDecimal128(reserved + amount),
        },
      },
      { new: true },
    ).exec();
    if (!claimed) return null;

    let execution: AutoInvestExecution | null = null;
    try {
      execution = await this.executions.create({
        amount: toDecimal128(amount),
        borrowerId: loan.borrowerId,
        configId: config.id,
        configVersion: config.configVersion,
        criteriaSnapshot: {
          loanProductIds: config.loanProductIds,
          maxInterestRate: config.maxInterestRate.toString(),
          minInterestRate: config.minInterestRate.toString(),
          riskLevels: config.riskLevels,
          termRanges: config.termRanges,
        },
        idempotencyKey: executionId,
        investorId: config.investorId,
        loanId: loan.id,
        status: 'PROCESSING',
      });
      const investment = await this.investments.create(config.investorId, loan.id, {
        amount,
        authorizationMethod: 'AUTO_INVEST_MANDATE',
        autoInvestConfigId: config.id,
        autoInvestExecutionId: execution.id,
        idempotencyKey: executionId,
        mandateId: config.mandateCode,
        origin: 'AUTO_INVEST',
        sourceSavingsAccountId: config.sourceSavingsAccountId ?? undefined,
      });
      await Promise.all([
        this.executions.updateOne(
          { id: execution.id },
          { $set: { investmentId: investment.id, status: 'COMPLETED' } },
        ).exec(),
        this.configs.updateOne(
          { id: config.id },
          {
            $inc: {
              activePrincipal: toDecimal128(amount),
              reservedAmount: toDecimal128(-amount),
            },
          },
        ).exec(),
      ]);
      return execution;
    } catch (error) {
      await this.configs.updateOne(
        { id: config.id },
        {
          $inc: {
            eligibleAmount: toDecimal128(amount),
            reservedAmount: toDecimal128(-amount),
          },
        },
      ).exec();
      if (execution) {
        await this.executions.updateOne(
          { id: execution.id },
          { $set: { failureCode: 'INVESTMENT_FAILED', status: 'FAILED' } },
        ).exec();
      }
      throw error;
    }
  }
}
