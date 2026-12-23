import { hasApplicationConsent } from '../loan/application-consent';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { LOAN_REVIEW_FILTER } from '@modules/loan/loan-review.policy';
import { LoanService } from '@modules/loan/loan.service';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { CopilotInsightsService } from './ai-copilot-insights.service';
import type { AiChatBadgeTone } from './ai-copilot.types';
import { CopilotToolContextService } from './copilot-tool-context.service';
import {
  type CopilotExecutionContext,
  escapeRegex,
  formatVnd,
  riskTone,
  toFiniteNumber,
} from './copilot-tool-support';
@Injectable()
export class CopilotLoanQueriesService {
  constructor(
    private readonly context: CopilotToolContextService,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @Inject(CopilotInsightsService)
    @Optional()
    private readonly insights: CopilotInsightsService | undefined,
    @Inject(LoanService)
    @Optional()
    private readonly loanService: LoanService | undefined,
  ) {}

  async runGetHighRiskLoans(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    this.context.assertCanReadLoans(ctx.user);
    const mode =
      args.mode === 'pending_review' || args.mode === 'overdue'
        ? args.mode
        : 'risky';
    const limit = Math.min(
      15,
      Math.max(1, Math.round(Number(args.limit) || 8)),
    );
    const rawMinPd = toFiniteNumber(args.minPdPercent);
    const minPd =
      rawMinPd !== null && rawMinPd > 0
        ? rawMinPd > 1
          ? rawMinPd / 100
          : rawMinPd
        : 0.25;

    const filter: Record<string, unknown> = {};
    if (mode === 'pending_review') {
      Object.assign(filter, LOAN_REVIEW_FILTER);
    } else if (mode === 'overdue') {
      filter.status = 'OVERDUE';
    } else {
      filter.$or = [
        {
          aiScoringStatus: 'COMPLETED',
          aiRiskLevel: { $in: ['HIGH', 'CRITICAL'] },
        },
        {
          aiScoringStatus: 'COMPLETED',
          aiProbabilityOfDefault: { $gte: minPd },
        },
        { status: 'OVERDUE' },
      ];
    }

    if (ctx.route === '/loans' || ctx.route === '/loan-applications') {
      const level = ctx.filters?.get('aiRiskLevel');
      if (level && ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(level))
        filter.aiRiskLevel = level;
      const state = ctx.filters?.get('status');
      if (state && mode === 'risky' && /^[A-Z_]+$/.test(state))
        filter.status = state;
      const repayment = ctx.filters?.get('repaymentStatus');
      if (repayment && /^[A-Z_]+$/.test(repayment))
        filter.repaymentStatus = repayment;
    }
    const search = typeof args.search === 'string' ? args.search.trim() : '';
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      const matchedUsers = await this.users
        .find({ fullName: pattern })
        .select('id')
        .limit(20)
        .lean()
        .exec();
      const matchedBorrowerIds = matchedUsers.map((u) => u.id);
      const searchCond = {
        $or: [
          { id: pattern },
          { referenceCode: pattern },
          ...(matchedBorrowerIds.length > 0
            ? [{ borrowerId: { $in: matchedBorrowerIds } }]
            : []),
        ],
      };
      if (Object.keys(filter).length > 0) {
        filter.$and = [{ ...filter }, searchCond];
        delete filter.$or;
        delete filter.status;
        delete filter.applicationStep;
      } else {
        Object.assign(filter, searchCond);
      }
    }

    const rows = await this.loans
      .find(filter)
      .sort({ aiProbabilityOfDefault: -1, submittedAt: -1, createdAt: -1 })
      .limit(limit)
      .select(
        'id referenceCode borrowerId amount termMonths annualInterestRate status applicationStep aiScoringStatus aiProbabilityOfDefault aiRiskLevel contractFlowVersion applicationConsentAt applicationSignatureStatus decisionOutcome overdueDays submittedAt disbursementStatus fineractProvisioningStatus fineractDisbursementStatus fineractPayoutStatus',
      )
      .lean()
      .exec();

    const borrowerIds = [
      ...new Set(rows.map((r) => r.borrowerId).filter(Boolean)),
    ];
    const borrowerUsers =
      borrowerIds.length > 0
        ? await this.users
            .find({ id: { $in: borrowerIds } })
            .select('id fullName')
            .lean()
            .exec()
        : [];
    const nameMap = new Map(borrowerUsers.map((u) => [u.id, u.fullName]));

    const llmItems = rows.map((loan, index) => {
      const amountVnd = toFiniteNumber(loan.amount) ?? 0;
      const pd =
        loan.aiScoringStatus === 'COMPLETED'
          ? toFiniteNumber(loan.aiProbabilityOfDefault)
          : null;
      const pdPercent = pd !== null ? Number((pd * 100).toFixed(2)) : null;
      const riskLevel =
        loan.aiScoringStatus === 'COMPLETED'
          ? (loan.aiRiskLevel ?? null)
          : null;
      const isReview =
        loan.status === LOAN_REVIEW_FILTER.status &&
        loan.applicationStep === LOAN_REVIEW_FILTER.applicationStep;

      this.context.pushUniqueCard(ctx, {
        kind: 'loan',
        id: loan.id,
        referenceCode: loan.referenceCode ?? undefined,
        title: loan.referenceCode || loan.id,
        subtitle: `${nameMap.get(loan.borrowerId) ?? 'Người vay'} · ${formatVnd(amountVnd)} · ${loan.termMonths} tháng`,
        href: isReview ? `/loan-applications/${loan.id}` : `/loans/${loan.id}`,
        badges: [
          ...(riskLevel
            ? [{ label: `Rủi ro ${riskLevel}`, tone: riskTone(riskLevel) }]
            : []),
          ...(pdPercent !== null
            ? [
                {
                  label: `xác suất vỡ nợ ${pdPercent}%`,
                  tone: (pdPercent >= 25
                    ? 'danger'
                    : 'warning') as AiChatBadgeTone,
                },
              ]
            : []),
          {
            label: String(loan.status),
            tone: loan.status === 'OVERDUE' ? 'danger' : 'neutral',
          },
        ],
      });

      return {
        alias: `HS-${index + 1}`,
        id: loan.id,
        referenceCode: loan.referenceCode ?? null,
        status: loan.status,
        applicationStep: loan.applicationStep ?? null,
        amountVnd,
        termMonths: loan.termMonths,
        pdPercent,
        riskLevel,
        contractFlowVersion: loan.contractFlowVersion,
        applicationConsentAt: loan.applicationConsentAt,
        applicationSignatureStatus:
          loan.applicationSignatureStatus ?? 'PENDING',
        decisionOutcome: loan.decisionOutcome ?? 'PENDING',
        overdueDays: loan.overdueDays ?? 0,
      };
    });

    return {
      mode,
      totalFound: await this.loans.countDocuments(filter),
      returnedCount: llmItems.length,
      items: llmItems,
    };
  }

  async runGetLoanDetail(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    this.context.assertCanReadLoans(ctx.user);
    const rawKey =
      typeof args.loanIdOrCode === 'string'
        ? args.loanIdOrCode.trim()
        : (/^\/(?:loans|loan-applications)\/([a-z\d_-]+)$/i.exec(
            ctx.route ?? '',
          )?.[1] ?? '');
    if (!rawKey) {
      return {
        error: true,
        message: 'Cần cung cấp ID hoặc mã referenceCode khoản vay.',
      };
    }
    const resolved = this.context.resolveIdFromHints(rawKey, 'loan', ctx);
    const loan = await this.loans
      .findOne({ $or: [{ id: resolved }, { referenceCode: resolved }] })
      .select(
        'id referenceCode borrowerId amount termMonths annualInterestRate status applicationStep aiScoringStatus aiProbabilityOfDefault aiRiskLevel contractFlowVersion applicationConsentAt applicationSignatureStatus decisionOutcome overdueDays submittedAt disbursementStatus fineractProvisioningStatus fineractDisbursementStatus fineractPayoutStatus',
      )
      .lean()
      .exec();

    if (!loan) {
      return { found: false, message: `Không tìm thấy khoản vay "${rawKey}".` };
    }

    const [borrowerUser, contractRows] = await Promise.all([
      this.users
        .findOne({ id: loan.borrowerId })
        .select('id fullName ekycStatus status enabled')
        .lean()
        .exec(),
      this.contracts
        .find({ loanId: loan.id })
        .select('id type scope status signatureMethod smartCaCertificateStatus')
        .limit(5)
        .lean()
        .exec(),
    ]);

    const amountVnd = toFiniteNumber(loan.amount) ?? 0;
    const annualRate = toFiniteNumber(loan.annualInterestRate);
    const pd =
      loan.aiScoringStatus === 'COMPLETED'
        ? toFiniteNumber(loan.aiProbabilityOfDefault)
        : null;
    const pdPercent = pd !== null ? Number((pd * 100).toFixed(2)) : null;
    const riskLevel =
      loan.aiScoringStatus === 'COMPLETED' ? (loan.aiRiskLevel ?? null) : null;
    const isReview =
      loan.status === LOAN_REVIEW_FILTER.status &&
      loan.applicationStep === LOAN_REVIEW_FILTER.applicationStep;

    this.context.pushUniqueCard(ctx, {
      kind: 'loan',
      id: loan.id,
      referenceCode: loan.referenceCode ?? undefined,
      title: loan.referenceCode || loan.id,
      subtitle: `${borrowerUser?.fullName ?? 'Người vay'} · ${formatVnd(amountVnd)} · ${loan.termMonths} tháng`,
      href: isReview ? `/loan-applications/${loan.id}` : `/loans/${loan.id}`,
      badges: [
        ...(riskLevel
          ? [{ label: `Rủi ro ${riskLevel}`, tone: riskTone(riskLevel) }]
          : []),
        ...(pdPercent !== null
          ? [
              {
                label: `xác suất vỡ nợ ${pdPercent}%`,
                tone: 'neutral' as const,
              },
            ]
          : []),
        {
          label:
            loan.contractFlowVersion === 2 && loan.applicationConsentAt
              ? 'Đã xác nhận hồ sơ'
              : `Đơn vay: ${loan.applicationSignatureStatus ?? 'PENDING'}`,
          tone: hasApplicationConsent(loan) ? 'success' : 'warning',
        },
      ],
    });

    const assessment = await this.insights?.assessment(loan, borrowerUser);
    if (assessment) ctx.reports.push(assessment);
    return {
      found: true,
      assessment,
      loan: {
        disbursementStatus: loan.disbursementStatus,
        fineractProvisioningStatus: loan.fineractProvisioningStatus,
        fineractDisbursementStatus: loan.fineractDisbursementStatus,
        fineractPayoutStatus: loan.fineractPayoutStatus,
        id: loan.id,
        referenceCode: loan.referenceCode ?? null,
        status: loan.status,
        applicationStep: loan.applicationStep ?? null,
        amountVnd,
        termMonths: loan.termMonths,
        annualInterestRatePercent: annualRate,
        pdPercent,
        riskLevel,
        contractFlowVersion: loan.contractFlowVersion,
        applicationConsentAt: loan.applicationConsentAt,
        applicationSignatureStatus:
          loan.applicationSignatureStatus ?? 'PENDING',
        decisionOutcome: loan.decisionOutcome ?? 'PENDING',
        overdueDays: loan.overdueDays ?? 0,
        borrowerEkycStatus: borrowerUser?.ekycStatus ?? 'NOT_STARTED',
      },
      contracts: contractRows.map((c) => ({
        id: c.id,
        type: c.type,
        scope: c.scope,
        status: c.status,
        signatureMethod: c.signatureMethod ?? null,
        smartCaCertificateStatus: c.smartCaCertificateStatus ?? null,
      })),
    };
  }

  async runPreviewAutoApprovalLoans(ctx: CopilotExecutionContext) {
    this.context.assertCanBatchApproveLoans(ctx.user);
    if (!this.loanService) {
      return {
        error: true,
        message: 'Dịch vụ LoanService hiện không khả dụng.',
      };
    }
    const preview = await this.loanService.previewAutoApprovalBatch();
    ctx.loanSnapshot = preview.loans.map((l) => l.id);
    for (const loan of preview.loans) {
      const pdPercent =
        loan.probabilityOfDefault !== null &&
        loan.probabilityOfDefault !== undefined
          ? Number((Number(loan.probabilityOfDefault) * 100).toFixed(2))
          : null;
      this.context.pushUniqueCard(ctx, {
        kind: 'loan',
        id: loan.id,
        referenceCode: loan.referenceCode ?? undefined,
        title: loan.referenceCode || loan.id,
        subtitle: `Đạt chuẩn tự duyệt · ${formatVnd(loan.amount)}`,
        href: `/loan-applications/${loan.id}`,
        badges: [
          { label: 'Đủ chuẩn Policy', tone: 'success' },
          ...(pdPercent !== null
            ? [
                {
                  label: `xác suất vỡ nợ ${pdPercent}%`,
                  tone: 'neutral' as const,
                },
              ]
            : []),
        ],
      });
    }

    return {
      policyVersion: preview.policy.policyVersion,
      thresholdPercent: Number(
        ((preview.policy.autoApprovalThreshold ?? 0) * 100).toFixed(2),
      ),
      maxAmountVnd: preview.policy.maxAutoApprovalAmount,
      hasMore: preview.hasMore,
      eligibleCount: preview.loans.length,
      loans: preview.loans.map((l, idx) => ({
        alias: `HS-${idx + 1}`,
        id: l.id,
        referenceCode: l.referenceCode ?? null,
        amountVnd: l.amount,
        pdPercent:
          l.probabilityOfDefault !== null &&
          l.probabilityOfDefault !== undefined
            ? Number((Number(l.probabilityOfDefault) * 100).toFixed(2))
            : null,
      })),
    };
  }
}
