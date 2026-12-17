import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import { AutoInvestConfig } from './schemas/auto-invest-config.schema';
import { AutoInvestExecution } from './schemas/auto-invest-execution.schema';
import {
  AutoInvestExecutionStaffQueryDto,
  AutoInvestStaffQueryDto,
} from './dto/auto-invest-staff-query.dto';

function toNum(value: unknown): number {
  const num = Number(value?.toString?.() ?? value ?? 0);
  return Number.isFinite(num) ? num : 0;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class AutoInvestStaffService {
  constructor(
    @InjectModel(AutoInvestConfig.name)
    private readonly configs: Model<AutoInvestConfig>,
    @InjectModel(AutoInvestExecution.name)
    private readonly executions: Model<AutoInvestExecution>,
    @InjectModel(User.name)
    private readonly users: Model<User>,
    @InjectModel(Loan.name)
    private readonly loans: Model<Loan>,
  ) {}

  async listConfigsForStaff(query: AutoInvestStaffQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};
    if (query.status) {
      filter.status = query.status;
    }

    const trimmedSearch = query.search?.trim();
    if (trimmedSearch) {
      const rx = new RegExp(escapeRegex(trimmedSearch), 'i');
      const matchedUsers = await this.users
        .find({
          $or: [
            { fullName: rx },
            { email: rx },
            { phoneNumber: rx },
            { id: rx },
          ],
        })
        .select('id -_id')
        .limit(200)
        .lean()
        .exec();
      const matchedUserIds = matchedUsers.map((u) => u.id);
      filter.$or = [
        ...(matchedUserIds.length
          ? [{ investorId: { $in: matchedUserIds } }]
          : []),
        { investorId: rx },
        { mandateCode: rx },
        { id: rx },
      ];
    }

    const [docs, total, statusGroups, totalMatchedExecutions] =
      await Promise.all([
        this.configs
          .find(filter)
          .sort({ status: 1, lastMatchedAt: -1, updatedAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean()
          .exec(),
        this.configs.countDocuments(filter).exec(),
        this.configs
          .aggregate<{
            _id: string;
            count: number;
            totalBudget: number;
            activePrincipal: number;
          }>([
            {
              $group: {
                _id: '$status',
                count: { $sum: 1 },
                totalBudget: { $sum: { $toDouble: '$totalBudget' } },
                activePrincipal: { $sum: { $toDouble: '$activePrincipal' } },
              },
            },
          ])
          .exec(),
        this.executions.countDocuments({ status: 'COMPLETED' }).exec(),
      ]);

    const pageInvestorIds = Array.from(new Set(docs.map((d) => d.investorId)));
    const pageConfigIds = docs.map((d) => d.id);

    type InvestorRow = {
      id: string;
      fullName: string;
      email: string | null;
      phoneNumber: string;
    };
    type ExecutionStatRow = {
      _id: string;
      matchedCount: number;
      matchedTotalAmount: number;
    };

    const [investorRows, executionStats]: [InvestorRow[], ExecutionStatRow[]] =
      await Promise.all([
        pageInvestorIds.length
          ? this.users
              .find({ id: { $in: pageInvestorIds } })
              .select('id fullName email phoneNumber -_id')
              .lean<InvestorRow[]>()
              .exec()
          : Promise.resolve([]),
        pageConfigIds.length
          ? this.executions
              .aggregate<ExecutionStatRow>([
                {
                  $match: {
                    configId: { $in: pageConfigIds },
                    status: 'COMPLETED',
                  },
                },
                {
                  $group: {
                    _id: '$configId',
                    matchedCount: { $sum: 1 },
                    matchedTotalAmount: { $sum: { $toDouble: '$amount' } },
                  },
                },
              ])
              .exec()
          : Promise.resolve([]),
      ]);

    const investorMap = new Map<string, InvestorRow>(
      investorRows.map((u) => [u.id, u]),
    );
    const executionMap = new Map<string, ExecutionStatRow>(
      executionStats.map((e) => [e._id, e]),
    );

    const items = docs.map((doc) => {
      const user = investorMap.get(doc.investorId);
      const stat = executionMap.get(doc.id);
      const totalBudget = toNum(doc.totalBudget);
      const activePrincipal = toNum(doc.activePrincipal);
      const reservedAmount = toNum(doc.reservedAmount);
      return {
        id: doc.id,
        investorId: doc.investorId,
        investorName: user?.fullName ?? null,
        investorEmail: user?.email ?? null,
        investorPhone: user?.phoneNumber ?? null,
        mandateCode: doc.mandateCode,
        status: doc.status,
        totalBudget,
        remainingBudget: Math.max(
          0,
          totalBudget - activePrincipal - reservedAmount,
        ),
        activePrincipal,
        reservedAmount,
        perLoanAmount: toNum(doc.perLoanAmount),
        perBorrowerLimit: toNum(doc.perBorrowerLimit),
        minInterestRate: toNum(doc.minInterestRate),
        maxInterestRate: toNum(doc.maxInterestRate),
        riskLevels: doc.riskLevels ?? [],
        termRanges: (doc.termRanges ?? []).map((r) => ({
          minMonths: r.minMonths,
          maxMonths: r.maxMonths,
        })),
        matchedCount: stat?.matchedCount ?? 0,
        matchedTotalAmount: stat?.matchedTotalAmount ?? 0,
        lastMatchedAt: doc.lastMatchedAt ?? null,
        signedAt: doc.signedAt ?? null,
        updatedAt: doc.updatedAt ?? null,
      };
    });

    const summary = {
      totalConfigs: 0,
      activeCount: 0,
      pausedCount: 0,
      cancelledCount: 0,
      totalActiveBudget: 0,
      totalActivePrincipal: 0,
      totalMatchedExecutions,
    };

    for (const group of statusGroups) {
      summary.totalConfigs += group.count;
      if (group._id === 'ACTIVE') {
        summary.activeCount = group.count;
        summary.totalActiveBudget = group.totalBudget;
        summary.totalActivePrincipal = group.activePrincipal;
      } else if (group._id === 'PAUSED') {
        summary.pausedCount = group.count;
      } else if (group._id === 'CANCELLED') {
        summary.cancelledCount = group.count;
      }
    }

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      summary,
    };
  }

  async listExecutionsForStaff(query: AutoInvestExecutionStaffQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    if (query.investorId?.trim()) filter.investorId = query.investorId.trim();
    if (query.loanId?.trim()) filter.loanId = query.loanId.trim();

    const trimmedSearch = query.search?.trim();
    if (trimmedSearch) {
      const rx = new RegExp(escapeRegex(trimmedSearch), 'i');
      const [matchedUsers, matchedLoans] = await Promise.all([
        this.users
          .find({
            $or: [
              { fullName: rx },
              { email: rx },
              { phoneNumber: rx },
              { id: rx },
            ],
          })
          .select('id -_id')
          .limit(200)
          .lean()
          .exec(),
        this.loans
          .find({
            $or: [{ referenceCode: rx }, { id: rx }],
          })
          .select('id -_id')
          .limit(200)
          .lean()
          .exec(),
      ]);
      const matchedUserIds = matchedUsers.map((u) => u.id);
      const matchedLoanIds = matchedLoans.map((l) => l.id);
      filter.$or = [
        ...(matchedUserIds.length
          ? [{ investorId: { $in: matchedUserIds } }]
          : []),
        ...(matchedLoanIds.length ? [{ loanId: { $in: matchedLoanIds } }] : []),
        { loanId: rx },
        { investorId: rx },
        { id: rx },
      ];
    }

    const [docs, total] = await Promise.all([
      this.executions
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.executions.countDocuments(filter).exec(),
    ]);

    const pageInvestorIds = Array.from(new Set(docs.map((d) => d.investorId)));
    const pageLoanIds = Array.from(new Set(docs.map((d) => d.loanId)));

    type ExecInvestorRow = {
      id: string;
      fullName: string;
      email: string | null;
    };
    type ExecLoanRow = {
      id: string;
      referenceCode: string | null;
      status: string;
    };

    const [investorRows, loanRows]: [ExecInvestorRow[], ExecLoanRow[]] =
      await Promise.all([
        pageInvestorIds.length
          ? this.users
              .find({ id: { $in: pageInvestorIds } })
              .select('id fullName email -_id')
              .lean<ExecInvestorRow[]>()
              .exec()
          : Promise.resolve([]),
        pageLoanIds.length
          ? this.loans
              .find({ id: { $in: pageLoanIds } })
              .select('id referenceCode status -_id')
              .lean<ExecLoanRow[]>()
              .exec()
          : Promise.resolve([]),
      ]);

    const investorMap = new Map<string, ExecInvestorRow>(
      investorRows.map((u) => [u.id, u]),
    );
    const loanMap = new Map<string, ExecLoanRow>(
      loanRows.map((l) => [l.id, l]),
    );

    const items = docs.map((doc) => {
      const user = investorMap.get(doc.investorId);
      const loan = loanMap.get(doc.loanId);
      return {
        id: doc.id,
        configId: doc.configId,
        investorId: doc.investorId,
        investorName: user?.fullName ?? null,
        investorEmail: user?.email ?? null,
        loanId: doc.loanId,
        loanReferenceCode: loan?.referenceCode ?? null,
        loanStatus: loan?.status ?? null,
        investmentId: doc.investmentId ?? null,
        amount: toNum(doc.amount),
        unitCount: doc.unitCount ?? null,
        status: doc.status,
        failureCode: doc.failureCode ?? null,
        createdAt: doc.createdAt ?? null,
      };
    });

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }
}
