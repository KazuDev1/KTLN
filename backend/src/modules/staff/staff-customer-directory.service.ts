import {
  mapDirectoryEkyc,
  toDirectoryNumber as toNumber,
} from './staff-customer-directory.mapper';
import { Injectable, Optional } from '@nestjs/common';
import { verifiedDebtGroup } from '@modules/loan/loan-debt-group';
import { InjectModel } from '@nestjs/mongoose';
import { Model, type PipelineStage } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import type { P2pCreditBand } from '@modules/credit-score/policies/credit-score.policy';
import { BorrowingCapacityService } from '@modules/loan/borrowing-capacity.service';
import { User } from '@modules/users/schemas/user.schema';
import { BorrowerProfile } from '@modules/borrower/schemas/borrower-profile.schema';
import { InvestorProfile } from '@modules/investor/schemas/investor-profile.schema';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { Investment } from '@modules/investment/schemas/investment.schema';
import {
  PRIMARY_COMMITTED_FILTER,
  PRIMARY_VOLUME_CONDITION,
} from '@modules/investment/investment-source';
import { FineractClientMapping } from '@modules/fineract/schemas/fineract-client.schema';
import { SavingsAccount } from '@modules/fineract/schemas/savings-account.schema';
import type { StaffCustomerDirectoryQueryDto } from './dto/staff-customer-directory.dto';
import {
  BlockchainService,
  type WorkflowDeliverySummary,
  type WorkflowEvent,
} from '@modules/blockchain/blockchain.service';

export type CustomerBlockchainQuery = {
  pageSize?: string;
  bookmark?: string;
  eventType?: string;
  paginated?: string;
};

export type CustomerBlockchainEventsPage = {
  items: WorkflowEvent[];
  nextBookmark: string;
  pageSize: number;
  hasMore: boolean;
  blockchainAvailable: boolean;
  deliverySummary: WorkflowDeliverySummary;
};

const ACTIVE_LOAN_STATUSES = [
  'FUNDING',
  'FUNDED',
  'ACTIVE',
  'OVERDUE',
] as const;
const ACTIVE_INVESTMENT_STATUSES = ['CONFIRMED', 'ACTIVE'] as const;

type CustomerKind = 'borrower' | 'investor';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class StaffCustomerDirectoryService {
  constructor(
    private readonly creditScoreService: CreditScoreService,
    _capacityService: BorrowingCapacityService,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(BorrowerProfile.name)
    private readonly borrowerProfiles: Model<BorrowerProfile>,
    @InjectModel(InvestorProfile.name)
    private readonly investorProfiles: Model<InvestorProfile>,
    @InjectModel(EkycProfile.name)
    private readonly ekycProfiles: Model<EkycProfile>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment>,
    @InjectModel(FineractClientMapping.name)
    private readonly fineractClients: Model<FineractClientMapping>,
    @InjectModel(SavingsAccount.name)
    private readonly savingsAccounts: Model<SavingsAccount>,
    @Optional() private readonly blockchain?: BlockchainService,
  ) {}

  async getBorrowerBlockchainEvents(
    userId: string,
    query?: CustomerBlockchainQuery,
  ): Promise<WorkflowEvent[] | CustomerBlockchainEventsPage> {
    return this.fetchCustomerBlockchainEvents('BORROWER', userId, query);
  }

  async getInvestorBlockchainEvents(
    userId: string,
    query?: CustomerBlockchainQuery,
  ): Promise<WorkflowEvent[] | CustomerBlockchainEventsPage> {
    return this.fetchCustomerBlockchainEvents('INVESTOR', userId, query);
  }

  private async fetchCustomerBlockchainEvents(
    role: 'BORROWER' | 'INVESTOR',
    userId: string,
    query?: CustomerBlockchainQuery,
  ): Promise<WorkflowEvent[] | CustomerBlockchainEventsPage> {
    await this.assertCustomerExists(userId);
    const wantsPaginated =
      query?.paginated === 'true' ||
      query?.pageSize !== undefined ||
      query?.bookmark !== undefined ||
      query?.eventType !== undefined;

    if (!wantsPaginated) {
      const events =
        role === 'BORROWER'
          ? await this.blockchain?.getWorkflowEventsBySubject(userId)
          : await this.blockchain?.getWorkflowEventsByActor(userId);
      return this.sortedWorkflowEvents(events);
    }

    const pageSize = Math.min(
      100,
      Math.max(1, Number(query?.pageSize ?? 25) || 25),
    );
    const bookmark = query?.bookmark?.trim() ?? '';
    const eventTypeFilter = query?.eventType?.trim().toUpperCase() || '';
    const emptySummary: WorkflowDeliverySummary = {
      pending: 0,
      retrying: 0,
      failed: 0,
      confirmed: 0,
    };

    const deliverySummary =
      (await this.blockchain
        ?.getOutboxSummaryForCustomer(userId, role)
        .catch(() => emptySummary)) ?? emptySummary;

    if (!this.blockchain || !this.blockchain.isEnabled()) {
      return {
        items: [],
        nextBookmark: '',
        pageSize,
        hasMore: false,
        blockchainAvailable: false,
        deliverySummary,
      };
    }

    try {
      const page =
        role === 'BORROWER'
          ? await this.blockchain.getWorkflowEventsBySubjectPaginated(
              userId,
              pageSize,
              bookmark,
            )
          : await this.blockchain.getWorkflowEventsByActorPaginated(
              userId,
              pageSize,
              bookmark,
            );
      const sorted = this.sortedWorkflowEvents(page.items);
      const filtered = eventTypeFilter
        ? sorted.filter((event) => event.eventType === eventTypeFilter)
        : sorted;
      return {
        items: filtered,
        nextBookmark: page.nextBookmark,
        pageSize: page.pageSize,
        hasMore: page.hasMore,
        blockchainAvailable: true,
        deliverySummary,
      };
    } catch {
      return {
        items: [],
        nextBookmark: '',
        pageSize,
        hasMore: false,
        blockchainAvailable: false,
        deliverySummary,
      };
    }
  }

  private async assertCustomerExists(userId: string) {
    const user = await this.users
      .findOne({ id: userId })
      .select('id')
      .lean()
      .exec();
    if (!user) throw new AppException(ErrorCode.USER_NOT_FOUND);
  }

  private sortedWorkflowEvents(events?: WorkflowEvent[]) {
    return (events ?? []).sort((left, right) =>
      right.recordedAt.localeCompare(left.recordedAt),
    );
  }

  async listBorrowers(query: StaffCustomerDirectoryQueryDto) {
    const result = await this.list('borrower', query);
    return { ...result, summary: await this.borrowerSummary() };
  }

  async listInvestors(query: StaffCustomerDirectoryQueryDto) {
    const result = await this.list('investor', query);
    return { ...result, summary: await this.investorSummary() };
  }

  async getBorrower(userId: string) {
    return this.getCustomerDetail('borrower', userId);
  }

  async getInvestor(userId: string) {
    return this.getCustomerDetail('investor', userId);
  }

  private async list(
    kind: CustomerKind,
    query: StaffCustomerDirectoryQueryDto,
  ) {
    const bands =
      kind === 'borrower' ? await this.creditScoreService.getActiveBands() : [];
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 7)));
    const profileCollection =
      kind === 'borrower' ? 'borrower_profiles' : 'investor_profiles';
    const profileAlias =
      kind === 'borrower' ? 'borrowerProfile' : 'investorProfile';
    const userMatch = this.userMatch(kind, query);
    const pipeline: PipelineStage[] = [
      { $match: userMatch },
      {
        $lookup: {
          from: profileCollection,
          localField: 'id',
          foreignField: 'userId',
          as: profileAlias,
        },
      },
      { $set: { [profileAlias]: { $arrayElemAt: [`$${profileAlias}`, 0] } } },
      {
        $lookup: {
          from: 'ekyc_profiles',
          localField: 'id',
          foreignField: 'userId',
          as: 'ekycProfile',
        },
      },
      { $set: { ekycProfile: { $arrayElemAt: ['$ekycProfile', 0] } } },
      {
        $set: {
          resolvedEkycStatus: {
            $ifNull: ['$ekycProfile.status', '$ekycStatus'],
          },
        },
      },
    ];

    if (query.ekycStatus) {
      pipeline.push({ $match: { resolvedEkycStatus: query.ekycStatus } });
    }
    if (kind === 'borrower' && query.creditRating) {
      const band = bands.find((item) => item.rating === query.creditRating);
      if (band) {
        pipeline.push({
          $match: {
            [`${profileAlias}.creditScore`]: {
              $gte: band.minimumScore,
              $lte: band.maximumScore,
            },
          },
        });
      }
    }

    if (kind === 'borrower') {
      pipeline.push({
        $lookup: {
          from: 'loans',
          let: { customerId: '$id' },
          pipeline: [
            { $match: { $expr: { $eq: ['$borrowerId', '$$customerId'] } } },
            {
              $group: {
                _id: null,
                loanCount: { $sum: 1 },
                activeLoanCount: {
                  $sum: {
                    $cond: [{ $in: ['$status', ACTIVE_LOAN_STATUSES] }, 1, 0],
                  },
                },
                totalBorrowedAmount: {
                  $sum: {
                    $cond: [{ $in: ['$status', ['STOPPED']] }, 0, '$amount'],
                  },
                },
              },
            },
          ],
          as: 'loanStats',
        },
      });
    } else {
      pipeline.push({
        $lookup: {
          from: 'investments',
          let: { customerId: '$id' },
          pipeline: [
            { $match: { $expr: { $eq: ['$investorId', '$$customerId'] } } },
            {
              $group: {
                _id: null,
                investmentCount: { $sum: 1 },
                activeInvestmentCount: {
                  $sum: {
                    $cond: [
                      { $in: ['$status', ACTIVE_INVESTMENT_STATUSES] },
                      1,
                      0,
                    ],
                  },
                },
                totalInvestedAmount: {
                  $sum: {
                    $cond: [PRIMARY_VOLUME_CONDITION, '$amount', 0],
                  },
                },
              },
            },
          ],
          as: 'investmentStats',
        },
      });
    }

    const sortField =
      kind === 'borrower' && query.sortBy === 'creditScore'
        ? `${profileAlias}.creditScore`
        : 'createdAt';
    const sortDirection = query.sortOrder === 'asc' ? 1 : -1;
    const statsAlias = kind === 'borrower' ? 'loanStats' : 'investmentStats';
    const projection =
      kind === 'borrower'
        ? {
            id: 1,
            fullName: 1,
            phoneNumber: 1,
            email: 1,
            status: 1,
            createdAt: 1,
            updatedAt: 1,
            lastLoginAt: 1,
            ekycStatus: '$resolvedEkycStatus',
            creditScore: `$${profileAlias}.creditScore`,
            debtGroup: `$${profileAlias}.debtGroup`,
            debtGroupVerificationPending: `$${profileAlias}.debtGroupVerificationPending`,
            loanCount: {
              $ifNull: [{ $arrayElemAt: [`$${statsAlias}.loanCount`, 0] }, 0],
            },
            activeLoanCount: {
              $ifNull: [
                { $arrayElemAt: [`$${statsAlias}.activeLoanCount`, 0] },
                0,
              ],
            },
            totalBorrowedAmount: {
              $ifNull: [
                { $arrayElemAt: [`$${statsAlias}.totalBorrowedAmount`, 0] },
                0,
              ],
            },
          }
        : {
            id: 1,
            fullName: 1,
            phoneNumber: 1,
            email: 1,
            status: 1,
            createdAt: 1,
            updatedAt: 1,
            lastLoginAt: 1,
            ekycStatus: '$resolvedEkycStatus',
            riskTolerance: `$${profileAlias}.riskTolerance`,
            investmentTier: `$${profileAlias}.investmentTier`,
            investmentCount: {
              $ifNull: [
                { $arrayElemAt: [`$${statsAlias}.investmentCount`, 0] },
                0,
              ],
            },
            activeInvestmentCount: {
              $ifNull: [
                { $arrayElemAt: [`$${statsAlias}.activeInvestmentCount`, 0] },
                0,
              ],
            },
            totalInvestedAmount: {
              $ifNull: [
                { $arrayElemAt: [`$${statsAlias}.totalInvestedAmount`, 0] },
                0,
              ],
            },
          };

    pipeline.push({
      $addFields: {
        ekycSortRank: {
          $cond: [{ $eq: ['$resolvedEkycStatus', 'APPROVED'] }, 0, 1],
        },
      },
    });

    pipeline.push({
      $facet: {
        items: [
          { $sort: { ekycSortRank: 1, [sortField]: sortDirection, _id: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $project: projection },
        ],
        total: [{ $count: 'value' }],
      },
    });

    const aggregateResult = await this.users.aggregate(pipeline).exec();
    const facet = aggregateResult[0] ?? { items: [], total: [] };
    const total = Number(
      (facet.total as Array<{ value?: number }>)[0]?.value ?? 0,
    );
    const items = (facet.items as Record<string, unknown>[]).map((item) =>
      this.mapListItem(kind, item, bands),
    );
    return {
      items,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  private mapListItem(
    kind: CustomerKind,
    item: Record<string, unknown>,
    bands: readonly P2pCreditBand[],
  ) {
    if (kind === 'borrower') {
      const creditScore = toNumber(item.creditScore);
      const band = bands.find(
        (candidate) =>
          creditScore != null &&
          creditScore >= candidate.minimumScore &&
          creditScore <= candidate.maximumScore,
      );
      return {
        id: String(item.id),
        fullName: String(item.fullName ?? ''),
        phoneNumber: (item.phoneNumber as string | null) ?? null,
        email: (item.email as string | null) ?? null,
        ekycStatus: String(item.ekycStatus ?? 'NOT_STARTED'),
        creditScore,
        creditRating: band?.rating ?? null,
        creditLimit: band?.maxLoanAmount ?? null,
        debtGroup: verifiedDebtGroup(item),
        loanCount: Number(item.loanCount ?? 0),
        activeLoanCount: Number(item.activeLoanCount ?? 0),
        totalBorrowedAmount: toNumber(item.totalBorrowedAmount) ?? 0,
        createdAt: item.createdAt ?? null,
        updatedAt: item.updatedAt ?? null,
        lastLoginAt: item.lastLoginAt ?? null,
        status: String(item.status ?? 'PENDING_REGISTRATION'),
      };
    }
    return {
      id: String(item.id),
      fullName: String(item.fullName ?? ''),
      phoneNumber: (item.phoneNumber as string | null) ?? null,
      email: (item.email as string | null) ?? null,
      ekycStatus: String(item.ekycStatus ?? 'NOT_STARTED'),
      investmentCount: Number(item.investmentCount ?? 0),
      activeInvestmentCount: Number(item.activeInvestmentCount ?? 0),
      totalInvestedAmount: toNumber(item.totalInvestedAmount) ?? 0,
      riskTolerance: (item.riskTolerance as string | null) ?? null,
      investmentTier: (item.investmentTier as string | null) ?? null,
      createdAt: item.createdAt ?? null,
      updatedAt: item.updatedAt ?? null,
      lastLoginAt: item.lastLoginAt ?? null,
      status: String(item.status ?? 'PENDING_REGISTRATION'),
    };
  }

  private async borrowerSummary() {
    const roleFilter = this.roleFilter('BORROWER');
    const [totalBorrowers, ekycApproved, activeBorrowerIds] = await Promise.all(
      [
        this.users.countDocuments(roleFilter).exec(),
        this.countResolvedEkyc('BORROWER', 'APPROVED'),
        this.loans
          .distinct('borrowerId', { status: { $in: ACTIVE_LOAN_STATUSES } })
          .exec(),
      ],
    );
    return {
      totalBorrowers,
      ekycApproved,
      ekycIncomplete: Math.max(0, totalBorrowers - ekycApproved),
      activeBorrowers: activeBorrowerIds.length,
    };
  }

  private async investorSummary() {
    const roleFilter = this.roleFilter('INVESTOR');
    const [totalInvestors, ekycApproved, activeAccounts, investmentTotal] =
      await Promise.all([
        this.users.countDocuments(roleFilter).exec(),
        this.countResolvedEkyc('INVESTOR', 'APPROVED'),
        this.users
          .countDocuments({ $and: [roleFilter, { status: 'ACTIVE' }] })
          .exec(),
        this.investments
          .aggregate([
            { $match: PRIMARY_COMMITTED_FILTER },
            { $group: { _id: null, total: { $sum: '$amount' } } },
          ])
          .exec(),
      ]);
    return {
      totalInvestors,
      ekycApproved,
      activeAccounts,
      totalInvestedAmount: toNumber(investmentTotal[0]?.total) ?? 0,
    };
  }

  private async countResolvedEkyc(
    kind: 'BORROWER' | 'INVESTOR',
    status: string,
  ) {
    const result = await this.users
      .aggregate([
        { $match: this.roleFilter(kind) },
        {
          $lookup: {
            from: 'ekyc_profiles',
            localField: 'id',
            foreignField: 'userId',
            as: 'ekycProfile',
          },
        },
        {
          $set: {
            resolvedEkycStatus: {
              $ifNull: [
                { $arrayElemAt: ['$ekycProfile.status', 0] },
                '$ekycStatus',
              ],
            },
          },
        },
        { $match: { resolvedEkycStatus: status } },
        { $count: 'value' },
      ])
      .exec();
    return Number(result[0]?.value ?? 0);
  }

  private userMatch(kind: CustomerKind, query: StaffCustomerDirectoryQueryDto) {
    const role = kind === 'borrower' ? 'BORROWER' : 'INVESTOR';
    const and: Record<string, unknown>[] = [this.roleFilter(role)];
    if (query.status === 'ACTIVE') and.push({ status: 'ACTIVE' });
    if (query.status === 'LOCKED') and.push({ status: { $ne: 'ACTIVE' } });
    if (query.fromDate || query.toDate) {
      const createdAt: Record<string, Date> = {};
      if (query.fromDate) createdAt.$gte = new Date(query.fromDate);
      if (query.toDate) {
        const exclusiveEnd = new Date(query.toDate);
        exclusiveEnd.setUTCDate(exclusiveEnd.getUTCDate() + 1);
        createdAt.$lt = exclusiveEnd;
      }
      and.push({ createdAt });
    }
    if (query.search?.trim()) {
      const escaped = escapeRegex(query.search.trim());
      and.push({
        $or: [
          { id: { $regex: escaped, $options: 'i' } },
          { fullName: { $regex: escaped, $options: 'i' } },
          { email: { $regex: escaped, $options: 'i' } },
          { phoneNumber: { $regex: escaped, $options: 'i' } },
        ],
      });
    }
    return and.length === 1 ? and[0] : { $and: and };
  }

  private roleFilter(kind: 'BORROWER' | 'INVESTOR') {
    return { $or: [{ roles: kind }, { primaryRole: kind }] };
  }

  private async getCustomerDetail(kind: CustomerKind, userId: string) {
    const role = kind === 'borrower' ? 'BORROWER' : 'INVESTOR';
    const user = await this.users
      .findOne({ $and: [this.roleFilter(role), { id: userId }] })
      .select(
        'id fullName phoneNumber email status primaryRole roles ekycStatus dateOfBirth gender createdAt updatedAt lastLoginAt',
      )
      .lean()
      .exec();
    if (!user) throw new AppException(ErrorCode.USER_NOT_FOUND);
    user.phoneNumber = user.phoneNumber ?? '';
    user.email = user.email ?? null;

    const [profile, ekyc, fineractClient, savingsAccounts] = await Promise.all([
      kind === 'borrower'
        ? this.borrowerProfiles
            .findOne({ userId })
            .select(
              'userId employmentStatus employerName monthlyIncome creditScore creditScoreUpdatedAt createdAt updatedAt',
            )
            .lean()
            .exec()
        : this.investorProfiles
            .findOne({ userId })
            .select(
              'userId bankName bankVerifiedAt riskTolerance investmentTier riskAssessmentAt createdAt updatedAt',
            )
            .lean()
            .exec(),
      this.ekycProfiles
        .findOne({ userId })
        .select(
          'id status documentType citizenIdMasked fullName dateOfBirth gender nationality permanentAddress currentAddress livenessResult faceMatchScore submittedAt reviewedAt approvedAt expiredAt retryCount createdAt updatedAt',
        )
        .lean()
        .exec(),
      this.fineractClients
        .findOne({ userId })
        .select(
          'id clientId accountNo officeId status activatedAt syncStatus lastSyncedAt createdAt updatedAt',
        )
        .lean()
        .exec(),
      this.savingsAccounts
        .find({ userId })
        .select(
          'id fineractClientId fineractSavingsAccountId fineractProductId accountNo status activatedAt bankCode bankName currency provider isDefault linkedAt lastSyncedAt createdAt updatedAt',
        )
        .sort({ isDefault: -1, createdAt: -1 })
        .lean()
        .exec(),
    ]);

    if (kind === 'borrower') {
      const borrowerProfile = profile as BorrowerProfile | null;
      const [recentLoans, loanSummary] = await Promise.all([
        this.loans
          .find({ borrowerId: userId })
          .select(
            'id amount fundedAmount outstandingPrincipal currency termMonths loanProductId purpose status createdAt submittedAt expectedDisbursementDate actualDisbursementDate blockchainStatus blockchainEventId blockchainTxId blockchainBlockNumber blockchainRecordedAt',
          )
          .sort({ createdAt: -1, _id: -1 })
          .limit(20)
          .lean()
          .exec(),
        this.loans
          .aggregate([
            { $match: { borrowerId: userId } },
            {
              $group: {
                _id: null,
                totalCount: { $sum: 1 },
                activeCount: {
                  $sum: {
                    $cond: [{ $in: ['$status', ACTIVE_LOAN_STATUSES] }, 1, 0],
                  },
                },
                totalAmount: {
                  $sum: {
                    $cond: [{ $in: ['$status', ['STOPPED']] }, 0, '$amount'],
                  },
                },
              },
            },
          ])
          .exec(),
      ]);
      const creditProfile =
        await this.creditScoreService.getCreditProfile(userId);
      // Operational capacity reads reconcile reservations and persist core balances.
      // Directory GET must not trigger those writes; no authoritative read snapshot exists.
      const capacity = null;
      const score = creditProfile.score;
      const band = creditProfile.band;
      return {
        user,
        profile: borrowerProfile
          ? {
              ...borrowerProfile,
              debtGroup: creditProfile.debtGroup,
              monthlyIncome: toNumber(borrowerProfile.monthlyIncome),
              creditScore: score,
            }
          : null,
        ekyc: mapDirectoryEkyc(ekyc),
        credit: {
          score,
          rating: band?.rating ?? null,
          creditLimit: band?.maxLoanAmount ?? null,
          debtGroup: creditProfile.debtGroup,
          updatedAt: borrowerProfile?.creditScoreUpdatedAt ?? null,
        },
        capacity,
        loanSummary: {
          totalCount: Number(loanSummary[0]?.totalCount ?? 0),
          activeCount: Number(loanSummary[0]?.activeCount ?? 0),
          totalAmount: toNumber(loanSummary[0]?.totalAmount) ?? 0,
        },
        recentLoans: recentLoans.map((loan) => ({
          ...loan,
          amount: toNumber(loan.amount) ?? 0,
          fundedAmount: toNumber(loan.fundedAmount) ?? 0,
          outstandingPrincipal: toNumber(loan.outstandingPrincipal) ?? 0,
          blockchainStatus: loan.blockchainStatus ?? 'NOT_RECORDED',
          blockchainEventId: loan.blockchainEventId ?? null,
          blockchainTxId: loan.blockchainTxId ?? null,
          blockchainBlockNumber: loan.blockchainBlockNumber ?? null,
          blockchainRecordedAt: loan.blockchainRecordedAt ?? null,
        })),
        fineract: this.safeFineract(fineractClient, savingsAccounts),
      };
    }

    const [recentInvestments, investmentSummary] = await Promise.all([
      this.investments
        .find({ investorId: userId })
        .select('id loanId amount status blockchainTxId createdAt updatedAt')
        .sort({ createdAt: -1, _id: -1 })
        .limit(20)
        .lean()
        .exec(),
      this.investments
        .aggregate([
          { $match: { investorId: userId } },
          {
            $group: {
              _id: null,
              totalCount: { $sum: 1 },
              activeCount: {
                $sum: {
                  $cond: [
                    { $in: ['$status', ACTIVE_INVESTMENT_STATUSES] },
                    1,
                    0,
                  ],
                },
              },
              totalAmount: {
                $sum: {
                  $cond: [PRIMARY_VOLUME_CONDITION, '$amount', 0],
                },
              },
            },
          },
        ])
        .exec(),
    ]);
    return {
      user,
      profile: profile ? { ...profile, bankAccount: undefined } : null,
      ekyc: mapDirectoryEkyc(ekyc),
      investmentSummary: {
        totalCount: Number(investmentSummary[0]?.totalCount ?? 0),
        activeCount: Number(investmentSummary[0]?.activeCount ?? 0),
        totalAmount: toNumber(investmentSummary[0]?.totalAmount) ?? 0,
      },
      recentInvestments: recentInvestments.map((investment) => ({
        ...investment,
        amount: toNumber(investment.amount) ?? 0,
      })),
      fineract: this.safeFineract(fineractClient, savingsAccounts),
    };
  }

  private safeFineract(client: any, savingsAccounts: any[]) {
    return {
      client: client
        ? {
            id: client.id ?? null,
            clientId: client.clientId ?? null,
            accountNo: client.accountNo ?? null,
            officeId: client.officeId ?? null,
            status: client.status ?? null,
            activatedAt: client.activatedAt ?? null,
            syncStatus: client.syncStatus ?? null,
            lastSyncedAt: client.lastSyncedAt ?? null,
          }
        : null,
      savingsAccounts: savingsAccounts.map((account) => ({
        ...account,
        accountNo: account.accountNo ?? null,
      })),
    };
  }
}
