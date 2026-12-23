import { hasApplicationConsent } from '../loan/application-consent';
import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { StaffAnalyticsService } from '@modules/staff/analytics/staff-analytics.service';
import {
  AnalyticsQueryDto,
  resolvePeriod,
  TIMEZONE,
} from '@modules/staff/analytics/analytics-query.dto';
import {
  LOAN_DUE_SERVICING_STATUSES,
  LOAN_SERVICING_STATUSES,
  UPCOMING_DUE_WINDOW_DAYS,
  servicingSnapshotFreshnessCutoff,
  upcomingDueWindow,
} from '@modules/loan/loan-servicing-snapshot';
import { LoanService } from '@modules/loan/loan.service';
import { verifiedDebtGroup } from '@modules/loan/loan-debt-group';
import type { BorrowerProfile } from '@modules/borrower/schemas/borrower-profile.schema';
import { evaluateLoanDecision } from '@modules/loan/loan-decision.policy';
import { SystemSettingsService } from '@modules/system-settings/system-settings.service';
import type { ChatReport } from './ai-copilot.types';

const decisionReasons: Record<string, string> = {
  BORROWER_NOT_ACTIVE: 'Tài khoản người vay chưa hoạt động',
  EKYC_NOT_APPROVED: 'Chưa duyệt eKYC',
  APPLICATION_CONSENT_REQUIRED: 'Chưa ký đơn vay',
  INVALID_AMOUNT: 'Cần xác minh số tiền',
  AI_RISK_UNAVAILABLE: 'Thiếu kết quả chấm điểm hợp lệ',
  AUTO_APPROVAL_DISABLED: 'Đang tắt duyệt tự động',
  AUTO_APPROVAL_AMOUNT_LIMIT_EXCEEDED: 'Vượt hạn mức tự động',
  PD_BELOW_AUTO_APPROVAL_THRESHOLD:
    'xác suất vỡ nợ thấp hơn ngưỡng duyệt tự động',
  PD_ABOVE_OR_EQUAL_AUTO_APPROVAL_THRESHOLD:
    'xác suất vỡ nợ bằng hoặc cao hơn ngưỡng duyệt tự động',
};
const DAY = 86400000;
const today = () =>
  new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const asOf = () => new Date().toISOString();
const num = (v: unknown) =>
  v == null || !Number.isFinite(Number(v)) ? null : Number(v);
const queryOptions = { maxTimeMS: 10000 };
export const REPORT_KINDS = [
  'operations',
  'risk',
  'disbursement',
  'repayment',
  'overdue',
  'portfolio',
];

@Injectable()
export class CopilotInsightsService {
  constructor(
    @InjectConnection() private readonly db: Connection,
    private readonly analytics: StaffAnalyticsService,
    private readonly settings: SystemSettingsService,
    private readonly loans: LoanService,
  ) {}

  async assessment(
    loan: {
      id: string;
      borrowerId: string;
      amount: unknown;
      annualInterestRate: unknown;
      termMonths: number;
      aiScoringStatus?: string | null;
      aiProbabilityOfDefault?: number | null;
      applicationSignatureStatus?: string | null;
      contractFlowVersion?: number;
      applicationConsentAt?: Date | null;
    },
    borrower: {
      status?: string;
      enabled?: boolean;
      ekycStatus?: string | null;
    } | null,
  ): Promise<ChatReport> {
    const userId = loan.borrowerId;
    const [profile, history, paid, policy] = await Promise.all([
      this.db.collection<BorrowerProfile>('borrower_profiles').findOne(
        { userId },
        {
          projection: {
            creditScore: 1,
            debtGroup: 1,
            debtGroupVerificationPending: 1,
            monthlyIncome: 1,
          },
        },
      ),
      this.db
        .collection('loans')
        .aggregate(
          [
            { $match: { borrowerId: userId, id: { $ne: loan.id } } },
            { $group: { _id: '$status', count: { $sum: 1 } } },
          ],
          queryOptions,
        )
        .toArray(),
      this.db.collection('payments').countDocuments(
        {
          userId,
          type: 'REPAYMENT',
          status: 'COMPLETED',
          repaymentRefunded: { $ne: true },
        },
        queryOptions,
      ),
      this.settings.getLoanRiskPolicy(),
    ]);
    const amount = num(loan.amount),
      rate = num(loan.annualInterestRate),
      income = num(profile?.monthlyIncome);
    const pd =
      loan.aiScoringStatus === 'COMPLETED'
        ? num(loan.aiProbabilityOfDefault)
        : null;
    const estimate =
      amount && rate !== null && rate >= 0
        ? this.loans.estimateMonthlyPaymentVnd(amount, rate, loan.termMonths)
        : null;
    const blockers: string[] = [];
    if (!borrower || borrower.enabled === false || borrower.status !== 'ACTIVE')
      blockers.push('BORROWER_NOT_ACTIVE');
    if (borrower?.ekycStatus !== 'APPROVED') blockers.push('EKYC_NOT_APPROVED');
    if (!hasApplicationConsent(loan))
      blockers.push('APPLICATION_CONSENT_REQUIRED');
    if (!amount || amount < 0) blockers.push('INVALID_AMOUNT');
    const evaluation = evaluateLoanDecision(
      {
        probabilityOfDefault: pd ?? NaN,
        loanAmount: amount ?? NaN,
        hardBlockers: blockers,
      },
      policy,
    );
    const count = (s: string) =>
      Number(history.find((h) => h._id === s)?.count ?? 0);
    return {
      title: 'Đối chiếu hồ sơ với chính sách',
      asOf: asOf(),
      source:
        'Hồ sơ người vay, khoản vay khác và bản ghi trả nợ PERA · loan-risk ' +
        policy.policyVersion +
        '. tỷ lệ trả nợ trên thu nhập ước tính chỉ tính khoản đang xem. Mô phỏng chính sách, chưa ra quyết định.',
      columns: ['Chỉ số', 'Giá trị'],
      rows: [
        ['Điểm nội bộ', num(profile?.creditScore)],
        ['Nhóm nợ', verifiedDebtGroup(profile) ?? 'Chưa xác minh'],
        ['xác suất vỡ nợ (%)', pd === null ? null : +(pd * 100).toFixed(2)],
        ['Trả mỗi tháng ước tính (đ)', estimate],
        [
          'tỷ lệ trả nợ trên thu nhập khoản này (%)',
          estimate && income && income > 0
            ? +((100 * estimate) / income).toFixed(2)
            : null,
        ],
        ['Đang hiệu lực', count('ACTIVE')],
        ['Quá hạn (OVERDUE)', count('OVERDUE')],
        ['Hoàn tất', count('COMPLETED')],
        ['Giao dịch trả nợ đã hoàn tất, chưa hoàn tiền', paid],
        [
          'Ngưỡng xác suất vỡ nợ duyệt tự động (< %)',
          policy.autoApprovalThreshold * 100,
        ],
        ['Hạn mức duyệt tự động (đ)', policy.maxAutoApprovalAmount],
        [
          'Chế độ theo chính sách',
          { AUTO: 'Tự động', MANUAL: 'Thủ công', ASSISTED: 'Có hỗ trợ' }[
            evaluation.mode
          ],
        ],
        [
          'Căn cứ',
          evaluation.reasons
            .map((code) => decisionReasons[code] ?? code)
            .join(', '),
        ],
      ],
    };
  }

  async operations(finance: boolean, ekyc: boolean): Promise<ChatReport> {
    const now = new Date(),
      stale = new Date(+now - DAY),
      window = upcomingDueWindow(now);
    const specs: [string, string, Record<string, unknown>, string][] = [];
    if (finance) {
      const fresh = {
        servicingScheduleAvailable: true,
        servicingScheduleSyncedAt: {
          $gte: servicingSnapshotFreshnessCutoff(now),
        },
      };
      specs.push(
        [
          'Đủ vốn, chờ giải ngân',
          'loans',
          { status: 'FUNDED' },
          '/loan-applications?status=FUNDED',
        ],
        [
          'Lỗi Fineract hoặc cần đối soát giải ngân',
          'loans',
          {
            $or: [
              { disbursementStatus: 'RECONCILIATION_REQUIRED' },
              ...[
                'fineractProvisioningStatus',
                'fineractDisbursementStatus',
                'fineractPayoutStatus',
              ].map((k) => ({ [k]: 'FAILED' })),
            ],
          },
          '/dashboard?queueKind=DISBURSEMENT#action-center',
        ],
        [
          'Hợp đồng chờ ký trên 24 giờ',
          'contracts',
          { status: 'PENDING', createdAt: { $lt: stale } },
          '/contracts',
        ],
        [
          'Hồ sơ vay chờ duyệt trên 24 giờ',
          'loans',
          {
            status: 'APPLICATION',
            applicationStep: 'REVIEW',
            submittedAt: { $lt: stale },
          },
          '/loan-applications',
        ],
        [
          'Sắp đến hạn (' + UPCOMING_DUE_WINDOW_DAYS + ' ngày)',
          'loans',
          {
            ...fresh,
            status: { $in: [...LOAN_DUE_SERVICING_STATUSES] },
            nextInstallmentDueAt: {
              $gte: window.start,
              $lt: window.endExclusive,
            },
            $or: [{ overdueDays: { $lte: 0 } }, { overdueDays: null }],
          },
          '/loans',
        ],
        [
          'Quá hạn',
          'loans',
          {
            ...fresh,
            status: { $in: [...LOAN_SERVICING_STATUSES] },
            $or: [{ overdueDays: { $gt: 0 } }, { status: 'OVERDUE' }],
          },
          '/loan-applications?overdueOnly=true',
        ],
        [
          'Thiếu lịch trả nợ mới',
          'loans',
          { status: { $in: [...LOAN_SERVICING_STATUSES] }, $nor: [fresh] },
          '/loans',
        ],
      );
    }
    if (ekyc)
      specs.push([
        'eKYC chờ trên 24 giờ',
        'ekyc_profiles',
        { status: 'SUBMITTED', submittedAt: { $lt: stale } },
        '/ekyc-reviews',
      ]);
    const rows: ChatReport['rows'] = await Promise.all(
      specs.map(
        async ([label, name, filter]) =>
          [
            label,
            await this.db.collection(name).countDocuments(filter, queryOptions),
          ] as [string, number],
      ),
    );
    const links = specs.map((s) => s[3]);
    if (ekyc) {
      const duplicates = await this.db
        .collection('ekyc_profiles')
        .aggregate(
          [
            {
              $match: {
                citizenIdHash: { $type: 'string', $ne: '' },
                userId: { $ne: null },
              },
            },
            {
              $group: {
                _id: '$citizenIdHash',
                users: { $addToSet: '$userId' },
              },
            },
            { $match: { 'users.1': { $exists: true } } },
            { $count: 'count' },
          ],
          queryOptions,
        )
        .toArray();
      rows.push([
        'Nhóm trùng định danh cần đối chiếu',
        duplicates[0]?.count ?? 0,
      ]);
      links.push('/ekyc-reviews');
    }
    return {
      title: 'Báo cáo vận hành hôm nay',
      source:
        'PERA · Trạng thái hiện tại. Mốc 24 giờ dùng để rà soát. Chỉ tính sắp đến hạn và quá hạn trên lịch đã đồng bộ gần đây. Các nhóm có thể trùng.',
      asOf: now.toISOString(),
      columns: ['Cần kiểm tra', 'Số lượng'],
      rows,
      links,
      chart: 1,
    };
  }

  async report(
    args: Record<string, unknown>,
    finance: boolean,
    ekyc: boolean,
  ): Promise<ChatReport> {
    if (args.kind === 'operations' && (finance || ekyc))
      return this.operations(finance, ekyc);
    if (!finance) throw new Error('FINANCIAL_DATA_READ');
    if (args.kind === 'portfolio') {
      if (typeof args.userId !== 'string' || !args.userId.trim())
        throw new Error('userId');
      if (args.customerType !== 'borrower' && args.customerType !== 'investor')
        throw new Error('customerType');
      const investor = args.customerType === 'investor';
      const role = investor ? 'INVESTOR' : 'BORROWER';
      const customer = await this.db
        .collection('users')
        .findOne(
          { id: args.userId, $or: [{ roles: role }, { primaryRole: role }] },
          { projection: { _id: 1 } },
        );
      if (!customer) throw new Error('customer not found');
      const result = await this.analytics.customerFinancialSummary(
        args.userId,
        investor ? 'investor' : 'borrower',
      );
      const labels: Record<string, string> = {
        amount: 'Tổng giao dịch',
        principalAmount: 'Gốc',
        interestAmount: 'Lãi',
        earlySettlementFeeAmount: 'Phí tất toán sớm',
        primaryInvestment: 'Vốn cam kết sơ cấp',
      };
      return {
        title: investor ? 'Danh mục nhà đầu tư' : 'Lịch sử trả nợ',
        asOf: result.asOf,
        source:
          'PERA · payments / investments, toàn bộ lịch sử ghi nhận, không phản ánh số dư hiện tại.',
        columns: ['Chỉ tiêu', 'VND'],
        rows: result.metrics.map((m) => [labels[m.id] ?? m.id, m.value]),
      };
    }
    if (args.kind === 'risk') {
      const groups = await this.db
        .collection('loans')
        .aggregate(
          [
            {
              $group: {
                _id: {
                  $cond: [
                    { $eq: ['$aiScoringStatus', 'COMPLETED'] },
                    '$aiRiskLevel',
                    null,
                  ],
                },
                count: { $sum: 1 },
              },
            },
            { $sort: { count: -1 } },
          ],
          queryOptions,
        )
        .toArray();
      return {
        title: 'Phân bổ rủi ro',
        source: 'loans · toàn bộ hồ sơ, trạng thái hiện tại',
        asOf: asOf(),
        columns: ['Mức rủi ro', 'Hồ sơ'],
        rows: groups.map((g) => [g._id ?? 'Chưa có kết quả', g.count]),
        chart: 1,
      };
    }
    const query = new AnalyticsQueryDto();
    query.bucket =
      args.bucket === 'week' || args.bucket === 'day' ? args.bucket : 'month';
    query.to = typeof args.to === 'string' ? args.to : today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(query.to)) throw new Error('to');
    const start = new Date(query.to);
    if (query.bucket === 'month') start.setUTCMonth(start.getUTCMonth() - 5, 1);
    else
      start.setUTCDate(
        start.getUTCDate() - (query.bucket === 'week' ? 55 : 29),
      );
    query.from =
      typeof args.from === 'string'
        ? args.from
        : start.toISOString().slice(0, 10);
    const period = resolvePeriod(query);
    const source =
      query.from +
      ' – ' +
      query.to +
      ' · giờ Việt Nam · kỳ biên có thể chưa đủ';
    if (args.kind === 'overdue') return this.overdue(query, source);
    if (!['disbursement', 'repayment'].includes(String(args.kind)))
      throw new Error('kind');
    const disburse = args.kind === 'disbursement';
    const name = disburse ? 'financial_movements' : 'payments';
    const match = disburse
      ? { type: 'BORROWER_DISBURSEMENT', status: 'COMPLETED', currency: 'VND' }
      : {
          type: 'REPAYMENT',
          status: 'COMPLETED',
          repaymentRefunded: { $ne: true },
        };
    const series = await this.analytics.series(
      name,
      match,
      'completedAt',
      'amount',
      query,
    );
    const principal = disburse
      ? null
      : await this.analytics.series(
          name,
          match,
          'completedAt',
          'principalAmount',
          query,
        );
    return {
      title: disburse ? 'Giải ngân' : 'Thu nợ thực tế',
      asOf: asOf(),
      source: name + ' · COMPLETED · ' + source,
      columns: [
        period.bucket === 'month'
          ? 'Tháng'
          : period.bucket === 'week'
            ? 'Đầu tuần'
            : 'Ngày',
        'Tổng (đ)',
        ...(principal ? ['Gốc (đ)'] : []),
      ],
      rows: series.map((item, i) => [
        item.date,
        item.value,
        ...(principal ? [principal[i].value] : []),
      ]),
      chart: 1,
    };
  }

  private async overdue(
    query: AnalyticsQueryDto,
    source: string,
  ): Promise<ChatReport> {
    const { start, end } = resolvePeriod(query);
    const dates: Date[] = [];
    for (
      const d = new Date(query.from!);
      d <= new Date(query.to!);
      d.setUTCMonth(d.getUTCMonth() + 1, 1)
    ) {
      dates.push(new Date(d.toISOString().slice(0, 7) + '-01T00:00:00+07:00'));
    }
    const rows: ChatReport['rows'] = [];
    for (let offset = 0; offset < dates.length; offset += 3) {
      const chunk = await Promise.all(
        dates.slice(offset, offset + 3).map(async (month, index) => {
          const i = offset + index;
          const from = i === 0 ? start : month,
            to = dates[i + 1] ?? end;
          const [summary] = await this.db
            .collection('loans')
            .aggregate(
              [
                {
                  $match: {
                    actualDisbursementDate: { $type: 'date', $lt: to },
                    $or: [
                      { settledAt: { $gte: from } },
                      {
                        settledAt: null,
                        status: { $in: ['ACTIVE', 'OVERDUE'] },
                      },
                    ],
                  },
                },
                {
                  $lookup: {
                    from: 'overdue_ledger',
                    localField: 'id',
                    foreignField: 'loanId',
                    pipeline: [
                      {
                        $match: {
                          asOfDate: { $gte: from, $lt: to },
                          overdueDays: { $gt: 0 },
                        },
                      },
                      { $limit: 1 },
                      { $project: { _id: 1 } },
                    ],
                    as: 'late',
                  },
                },
                {
                  $group: {
                    _id: null,
                    total: { $sum: 1 },
                    late: {
                      $sum: { $cond: [{ $gt: [{ $size: '$late' }, 0] }, 1, 0] },
                    },
                  },
                },
              ],
              queryOptions,
            )
            .toArray();
          const label = new Intl.DateTimeFormat('vi-VN', {
            month: '2-digit',
            year: 'numeric',
            timeZone: TIMEZONE,
          }).format(month);
          const row: ChatReport['rows'][number] = [
            label,
            summary?.total ?? 0,
            summary?.late ?? 0,
            summary?.total && summary.late
              ? +((100 * summary.late) / summary.total).toFixed(2)
              : null,
          ];
          return row;
        }),
      );
      rows.push(...chunk);
    }
    return {
      title: 'Khoản có ghi nhận quá hạn theo tháng',
      asOf: asOf(),
      source:
        source +
        '. Tỷ lệ theo overdue_ledger trên khoản có ngày giải ngân thực và còn hiệu lực trong kỳ (theo settledAt hoặc ACTIVE/OVERDUE). Thiếu ghi nhận không chứng minh không quá hạn. Không phải tỷ lệ nợ xấu.',
      columns: ['Tháng', 'Trong kỳ', 'Có ghi nhận', 'Tỷ lệ (%)'],
      rows,
      chart: 3,
    };
  }
}
