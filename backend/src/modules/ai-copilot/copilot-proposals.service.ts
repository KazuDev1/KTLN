import { hasApplicationConsent } from '../loan/application-consent';
import { requireReviewer } from '@common/security/review-permissions';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { LOAN_REVIEW_FILTER } from '@modules/loan/loan-review.policy';
import { LoanService } from '@modules/loan/loan.service';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'crypto';
import type { Model } from 'mongoose';
import type { AiChatPendingAction } from './ai-copilot.types';
import { CopilotToolContextService } from './copilot-tool-context.service';
import {
  ACTION_TOKEN_TTL_MS,
  type CopilotExecutionContext,
  DEFAULT_EKYC_APPROVE_REASON,
  formatVnd,
  toFiniteNumber,
} from './copilot-tool-support';
import { CopilotVerificationQueriesService } from './copilot-verification-queries.service';
@Injectable()
export class CopilotProposalsService {
  constructor(
    private readonly context: CopilotToolContextService,
    private readonly copilotVerificationQueries: CopilotVerificationQueriesService,
    @InjectModel(EkycProfile.name)
    private readonly ekycProfiles: Model<EkycProfile>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @Inject(LoanService)
    @Optional()
    private readonly loanService: LoanService | undefined,
  ) {}

  async runProposeEkycDecision(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    requireReviewer(ctx.user, 'decideEkyc');
    const action = args.action;
    if (action !== 'APPROVE' && action !== 'REJECT') {
      return {
        prepared: false,
        error: true,
        message: 'Cần chỉ rõ APPROVE hoặc REJECT.',
      };
    }
    const rawReason = typeof args.reason === 'string' ? args.reason.trim() : '';
    if (action === 'REJECT' && rawReason.length < 5) {
      return {
        error: true,
        message:
          'Từ chối hồ sơ eKYC bắt buộc phải có lý do rõ ràng (tối thiểu 5 ký tự).',
      };
    }
    const reason =
      action === 'APPROVE' ? DEFAULT_EKYC_APPROVE_REASON : rawReason;

    const rawIds = Array.isArray(args.profileIds)
      ? args.profileIds
          .filter((v): v is string => typeof v === 'string')
          .map((v) => this.context.resolveIdFromHints(v, 'ekyc', ctx))
          .filter(Boolean)
      : [];

    if (
      (args.profileIds !== undefined &&
        (!Array.isArray(args.profileIds) ||
          !rawIds.length ||
          rawIds.length !== args.profileIds.length)) ||
      new Set(rawIds).size !== rawIds.length ||
      rawIds.length > 20 ||
      (args.mode === 'ready_batch' && action !== 'APPROVE')
    ) {
      return {
        prepared: false,
        message: 'Kiểm tra lại danh sách và thao tác (tối đa 20 hồ sơ).',
      };
    }
    const recent = ctx.recentEntities
      .filter((r) => r.kind === 'ekyc')
      .map((r) => r.id);
    const snapshot = ctx.ekycSnapshot ?? (recent.length ? recent : undefined);
    if (snapshot && rawIds.some((id) => !snapshot.includes(id))) {
      return {
        prepared: false,
        message: 'Hãy tra cứu lại đúng danh sách trước khi đề xuất.',
      };
    }
    const currentId = /^\/ekyc-reviews\/([a-z\d_-]+)$/i.exec(
      ctx.route ?? '',
    )?.[1];
    if (
      currentId &&
      snapshot &&
      !snapshot.includes(currentId) &&
      !rawIds.length
    ) {
      return {
        prepared: false,
        message: 'Vui lòng kiểm tra lại hồ sơ đang mở trước khi lập đề xuất.',
      };
    }
    const ids = rawIds.length
      ? rawIds
      : args.mode === 'ready_batch'
        ? currentId
          ? [currentId]
          : snapshot
        : [];
    const batchFilter: Record<string, unknown> = ids
      ? { id: { $in: ids } }
      : this.copilotVerificationQueries.readyFilter(ctx.user.id);
    const profiles = await this.ekycProfiles
      .find(batchFilter)
      .sort({ submittedAt: -1, updatedAt: -1, id: 1 })
      .limit(20)
      .select(
        'id fullName citizenIdMasked status livenessResult faceMatchScore expiryDate reviewerId version',
      )
      .lean()
      .exec();
    if (ids) {
      if (
        !ids.length ||
        profiles.length !== new Set(ids).size ||
        profiles.some((p) => !ids.includes(p.id))
      ) {
        return {
          prepared: false,
          message: 'Danh sách hồ sơ đã thay đổi hoặc trống, hãy tra cứu lại.',
        };
      }
      profiles.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    }

    if (profiles.length === 0) {
      return {
        prepared: false,
        message: 'Không tìm thấy hồ sơ eKYC chờ duyệt khớp yêu cầu.',
      };
    }

    const readyProfiles: typeof profiles = [];
    const skippedManualCheck: Array<{ id: string; reasons: string[] }> = [];

    for (const profile of profiles) {
      if (profile.status !== 'SUBMITTED') {
        skippedManualCheck.push({
          id: profile.id,
          reasons: [`Hồ sơ đang ở trạng thái ${profile.status}`],
        });
        continue;
      }
      const assessment = this.copilotVerificationQueries.evaluateEkycReadiness(
        profile,
        ctx.user.id,
      );
      if (action === 'APPROVE' && !assessment.readyToApprove) {
        skippedManualCheck.push({
          id: profile.id,
          reasons: assessment.reasons,
        });
        this.context.pushUniqueCard(ctx, {
          kind: 'ekyc',
          id: profile.id,
          title: profile.fullName || `Hồ sơ eKYC ${profile.id.slice(0, 12)}`,
          subtitle: `CCCD: ${profile.citizenIdMasked ?? '—'} · Cần soi ảnh trực tiếp`,
          href: `/ekyc-reviews/${profile.id}`,
          badges: [{ label: 'Chặn duyệt nhanh', tone: 'warning' }],
        });
        continue;
      }
      if (assessment.lockedByOther) {
        skippedManualCheck.push({
          id: profile.id,
          reasons: ['Đang có cán bộ khác nhận xử lý'],
        });
        continue;
      }
      readyProfiles.push(profile);
    }

    if (readyProfiles.length === 0) {
      return {
        prepared: false,
        message:
          'Không có hồ sơ eKYC nào đủ điều kiện duyệt trực tiếp trong chat; các hồ sơ cần đối chiếu ảnh đã được gắn liên kết mở màn hình /ekyc-reviews/:id.',
        skippedNeedsManualCheck: skippedManualCheck,
      };
    }

    const actionToken = `act_${randomBytes(18).toString('base64url')}`;
    const expiresAtMs = Date.now() + ACTION_TOKEN_TTL_MS;
    await this.context.savePendingAction({
      actionToken,
      actorUserId: ctx.user.id,
      kind: 'ekyc_decision',
      expiresAt: expiresAtMs,
      payload: {
        kind: 'ekyc_decision',
        action,
        reason,
        items: readyProfiles.map((p) => ({
          profileId: p.id,
          expectedVersion: Number(p.version ?? 0),
        })),
      },
    });

    const pendingAction: AiChatPendingAction = {
      actionToken,
      kind: 'ekyc_decision',
      title:
        action === 'APPROVE'
          ? `Xác nhận duyệt ${readyProfiles.length} hồ sơ eKYC`
          : `Xác nhận từ chối ${readyProfiles.length} hồ sơ eKYC`,
      summary:
        action === 'APPROVE'
          ? 'Các hồ sơ đạt đủ kiểm tra Liveness, Face Match ≥ 85% và giấy tờ còn hạn.'
          : `Lý do mặc định: "${reason}". Bạn có thể chỉnh lý do trước khi xác nhận.`,
      variant: action === 'APPROVE' ? 'approve' : 'reject',
      targetCount: readyProfiles.length,
      targets: readyProfiles.map((p) => {
        const score = toFiniteNumber(p.faceMatchScore);
        return {
          id: p.id,
          label: p.fullName || p.id,
          subtitle: `CCCD: ${p.citizenIdMasked ?? '—'} · Khớp mặt: ${
            score !== null ? `${score.toFixed(1)}%` : '—'
          }`,
          href: `/ekyc-reviews/${p.id}`,
        };
      }),
      requiresReason: action === 'REJECT',
      defaultReason: reason,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
    ctx.pendingActions.push(pendingAction);

    return {
      prepared: true,
      action,
      targetCount: readyProfiles.length,
      readyIds: readyProfiles.map((p) => p.id),
      skippedNeedsManualCheck: skippedManualCheck,
    };
  }

  async runProposeLoanDecision(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    requireReviewer(ctx.user, 'decideLoan');
    const action = args.action;
    if (action !== 'APPROVE' && action !== 'REJECT') {
      return {
        prepared: false,
        error: true,
        message: 'Cần chỉ rõ APPROVE hoặc REJECT.',
      };
    }
    const rawKey =
      typeof args.loanIdOrCode === 'string' ? args.loanIdOrCode.trim() : '';
    const resolved = this.context.resolveIdFromHints(rawKey, 'loan', ctx);
    if (!resolved) {
      return { prepared: false, message: 'Thiếu mã hồ sơ vay.' };
    }

    const rawReason = typeof args.reason === 'string' ? args.reason.trim() : '';
    if (action === 'REJECT' && rawReason.length < 5) {
      return {
        prepared: false,
        message: 'Từ chối khoản vay bắt buộc nêu lý do tối thiểu 5 ký tự.',
      };
    }

    const loan = await this.loans
      .findOne({ $or: [{ id: resolved }, { referenceCode: resolved }] })
      .select(
        'id referenceCode borrowerId amount termMonths status applicationStep contractFlowVersion applicationConsentAt applicationSignatureStatus decisionOutcome aiProbabilityOfDefault aiRiskLevel aiScoringStatus',
      )
      .lean()
      .exec();

    if (!loan) {
      return {
        prepared: false,
        message: `Không tìm thấy khoản vay "${rawKey}".`,
      };
    }
    if (
      loan.status !== LOAN_REVIEW_FILTER.status ||
      loan.applicationStep !== LOAN_REVIEW_FILTER.applicationStep ||
      (loan.decisionOutcome && loan.decisionOutcome !== 'PENDING')
    ) {
      return {
        prepared: false,
        message: `Khoản vay ${loan.referenceCode || loan.id} không còn ở bước chờ phê duyệt REVIEW.`,
      };
    }
    if (action === 'APPROVE' && !hasApplicationConsent(loan)) {
      return {
        prepared: false,
        message: `Khoản vay ${loan.referenceCode || loan.id} chưa được người vay ký đơn vay điện tử (SIGNED).`,
      };
    }

    const borrowerUser = await this.users
      .findOne({ id: loan.borrowerId })
      .select('fullName')
      .lean()
      .exec();
    const amountVnd = toFiniteNumber(loan.amount) ?? 0;
    const pd =
      loan.aiScoringStatus === 'COMPLETED'
        ? toFiniteNumber(loan.aiProbabilityOfDefault)
        : null;
    const pdText = pd !== null ? `${(pd * 100).toFixed(2)}%` : '—';

    const actionToken = `act_${randomBytes(18).toString('base64url')}`;
    const expiresAtMs = Date.now() + ACTION_TOKEN_TTL_MS;
    await this.context.savePendingAction({
      actionToken,
      actorUserId: ctx.user.id,
      kind: 'loan_decision',
      expiresAt: expiresAtMs,
      payload: {
        kind: 'loan_decision',
        loanId: loan.id,
        action,
        reason: rawReason || undefined,
      },
    });

    ctx.pendingActions.push({
      actionToken,
      kind: 'loan_decision',
      title:
        action === 'APPROVE'
          ? `Xác nhận duyệt khoản vay ${loan.referenceCode || loan.id}`
          : `Xác nhận từ chối khoản vay ${loan.referenceCode || loan.id}`,
      summary: `${formatVnd(amountVnd)} · ${loan.termMonths} tháng · xác suất vỡ nợ: ${pdText}${
        loan.aiRiskLevel ? ` · Rủi ro ${loan.aiRiskLevel}` : ''
      }`,
      variant: action === 'APPROVE' ? 'approve' : 'reject',
      targetCount: 1,
      targets: [
        {
          id: loan.id,
          label: `${loan.referenceCode || loan.id} (${borrowerUser?.fullName ?? 'Người vay'})`,
          subtitle: `${formatVnd(amountVnd)} · ${loan.termMonths} tháng · xác suất vỡ nợ ${pdText}`,
          href: `/loan-applications/${loan.id}`,
        },
      ],
      requiresReason: action === 'REJECT',
      defaultReason: rawReason || undefined,
      expiresAt: new Date(expiresAtMs).toISOString(),
    });

    return {
      prepared: true,
      loanId: loan.id,
      referenceCode: loan.referenceCode ?? null,
      action,
    };
  }

  async runProposeLoanBatch(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    this.context.assertCanBatchApproveLoans(ctx.user);
    if (!this.loanService) {
      return {
        prepared: false,
        message: 'Dịch vụ LoanService hiện không khả dụng.',
      };
    }
    const preview = await this.loanService.previewAutoApprovalBatch();
    if (!preview.loans.length) {
      return {
        prepared: false,
        message:
          'Hiện không có khoản vay nào đạt đủ điều kiện tự động phê duyệt.',
      };
    }

    const requestedIds = Array.isArray(args.loanIds)
      ? new Set(
          args.loanIds
            .filter((v): v is string => typeof v === 'string')
            .map((v) => v.trim())
            .filter(Boolean),
        )
      : null;
    if (
      args.loanIds !== undefined &&
      (!Array.isArray(args.loanIds) ||
        !requestedIds?.size ||
        requestedIds.size !== args.loanIds.length)
    ) {
      return { prepared: false, message: 'Danh sách khoản vay không hợp lệ.' };
    }
    const recentLoans = ctx.recentEntities
      .filter((r) => r.kind === 'loan')
      .map((r) => r.id);
    const snapshot =
      ctx.loanSnapshot ?? (recentLoans.length ? recentLoans : undefined);
    const candidates = snapshot
      ? preview.loans.filter((l) => snapshot.includes(l.id))
      : preview.loans;
    const selected = requestedIds
      ? candidates.filter(
          (l) =>
            requestedIds.has(l.id) ||
            (l.referenceCode && requestedIds.has(l.referenceCode)),
        )
      : candidates;

    if (
      selected.length === 0 ||
      (requestedIds && requestedIds.size !== selected.length) ||
      (!requestedIds && snapshot && snapshot.length !== selected.length)
    ) {
      return {
        prepared: false,
        message: 'Các khoản vay được chọn không còn hợp lệ trong lô đạt chuẩn.',
      };
    }

    const actionToken = `act_${randomBytes(18).toString('base64url')}`;
    const expiresAtMs = Date.now() + ACTION_TOKEN_TTL_MS;
    await this.context.savePendingAction({
      actionToken,
      actorUserId: ctx.user.id,
      kind: 'loan_batch_approve',
      expiresAt: expiresAtMs,
      payload: {
        kind: 'loan_batch_approve',
        loanIds: selected.map((l) => l.id),
        policyVersion: preview.policy.policyVersion,
      },
    });

    ctx.pendingActions.push({
      actionToken,
      kind: 'loan_batch_approve',
      title: `Xác nhận duyệt hàng loạt ${selected.length} khoản vay đạt chuẩn`,
      summary: `Điều kiện duyệt tự động: xác suất vỡ nợ dưới ${(
        (preview.policy.autoApprovalThreshold ?? 0) * 100
      ).toFixed(1)}%.`,
      variant: 'approve',
      targetCount: selected.length,
      targets: selected.map((l) => ({
        id: l.id,
        label: l.referenceCode || l.id,
        subtitle: `${formatVnd(l.amount)} · xác suất vỡ nợ ${
          l.probabilityOfDefault !== null &&
          l.probabilityOfDefault !== undefined
            ? `${(Number(l.probabilityOfDefault) * 100).toFixed(2)}%`
            : '—'
        }`,
        href: `/loan-applications/${l.id}`,
      })),
      requiresReason: false,
      expiresAt: new Date(expiresAtMs).toISOString(),
    });

    return {
      prepared: true,
      policyVersion: preview.policy.policyVersion,
      targetCount: selected.length,
      loanIds: selected.map((l) => l.id),
    };
  }
}
