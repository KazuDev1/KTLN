import { ContractService } from '@modules/contract/contract.service';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { CopilotToolContextService } from './copilot-tool-context.service';
import {
  contractStatusTone,
  type CopilotExecutionContext,
  type EkycReadinessAssessment,
  escapeRegex,
  MIN_EKYC_FACE_MATCH_SCORE,
  toFiniteNumber,
  vietnamDateStart,
} from './copilot-tool-support';
@Injectable()
export class CopilotVerificationQueriesService {
  constructor(
    private readonly context: CopilotToolContextService,
    @Inject(ContractService)
    @Optional()
    private readonly contractService: ContractService | undefined,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @InjectModel(EkycProfile.name)
    private readonly ekycProfiles: Model<EkycProfile>,
  ) {}

  async runListContracts(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    this.context.assertCanReadLoans(ctx.user);
    const limit = Math.min(
      15,
      Math.max(1, Math.round(Number(args.limit) || 8)),
    );
    const current = ctx.route === '/contracts' ? ctx.filters : undefined;
    const status =
      typeof args.status === 'string'
        ? args.status.trim()
        : current?.get('status') || undefined;
    const scope =
      typeof args.scope === 'string' ? args.scope : current?.get('scope');
    const loanId =
      typeof args.loanId === 'string'
        ? args.loanId
        : current?.get('loanId') || undefined;
    const search =
      typeof args.search === 'string' && args.search.trim()
        ? args.search.trim()
        : undefined;

    if (this.contractService) {
      const result = (await this.contractService.listForStaff({
        status: status as never,
        scope:
          scope === 'APPLICATION' || scope === 'FUNDED' ? scope : undefined,
        loanId,
        search,
        page: 1,
        limit,
      })) as {
        total?: number;
        items?: Array<{
          id: string;
          loanId?: string | null;
          loanStatus?: string | null;
          type: string;
          scope: string;
          status: string;
          signatureMethod?: string | null;
          smartCaCertificateStatus?: string | null;
          borrowerName?: string | null;
        }>;
      };
      const items = (result.items ?? []).slice(0, limit);
      const llmContracts = items.map((c) => {
        this.context.pushUniqueCard(ctx, {
          kind: 'contract',
          id: c.id,
          title: `Hợp đồng ${c.type} · ${c.id.slice(0, 12)}`,
          subtitle: `${c.borrowerName || 'Người vay'} · Khoản vay ${c.loanId || '—'}`,
          href: `/contracts?${c.loanId ? 'loanId' : 'search'}=${encodeURIComponent(c.loanId || c.id)}`,
          badges: [
            { label: String(c.status), tone: contractStatusTone(c.status) },
            ...(c.signatureMethod
              ? [{ label: String(c.signatureMethod), tone: 'neutral' as const }]
              : []),
          ],
        });
        return {
          id: c.id,
          loanId: c.loanId ?? null,
          loanStatus: c.loanStatus ?? null,
          type: c.type,
          scope: c.scope,
          status: c.status,
          signatureMethod: c.signatureMethod ?? null,
          smartCaCertificateStatus: c.smartCaCertificateStatus ?? null,
        };
      });
      return {
        totalFound: result.total ?? llmContracts.length,
        contracts: llmContracts,
      };
    }

    const filter: Record<string, unknown> = {};
    if (status) filter.status = status;
    if (scope) filter.scope = scope;
    if (loanId) filter.loanId = loanId;
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ id: pattern }, { loanId: pattern }];
    }
    const rows = await this.contracts
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .select(
        'id loanId type scope status signatureMethod smartCaCertificateStatus',
      )
      .lean()
      .exec();

    rows.forEach((c) => {
      this.context.pushUniqueCard(ctx, {
        kind: 'contract',
        id: c.id,
        title: `Hợp đồng ${c.type} · ${c.id.slice(0, 12)}`,
        subtitle: `Khoản vay ${c.loanId || '—'}`,
        href: `/contracts?${c.loanId ? 'loanId' : 'search'}=${encodeURIComponent(c.loanId || c.id)}`,
        badges: [
          { label: String(c.status), tone: contractStatusTone(c.status) },
        ],
      });
    });

    return {
      totalFound: await this.contracts.countDocuments(filter),
      contracts: rows.map((c) => ({
        id: c.id,
        loanId: c.loanId ?? null,
        type: c.type,
        scope: c.scope,
        status: c.status,
        signatureMethod: c.signatureMethod ?? null,
        smartCaCertificateStatus: c.smartCaCertificateStatus ?? null,
      })),
    };
  }

  async runListPendingEkyc(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    this.context.assertCanReadEkyc(ctx.user);
    const limit = Math.min(
      20,
      Math.max(1, Math.round(Number(args.limit) || 10)),
    );
    const onlyReady = args.onlyReady === true;

    const profileId =
      typeof args.profileId === 'string'
        ? this.context.resolveIdFromHints(args.profileId, 'ekyc', ctx)
        : (/^\/ekyc-reviews\/([a-z\d_-]+)$/i.exec(ctx.route ?? '')?.[1] ?? '');
    const filter: Record<string, unknown> = {
      status: 'SUBMITTED',
      ...(profileId ? { id: profileId } : {}),
    };
    const readyFilter: Record<string, unknown> = {
      ...this.readyFilter(ctx.user.id),
      ...filter,
    };
    const [totalPending, readyCount] = await Promise.all([
      this.ekycProfiles.countDocuments(filter),
      this.ekycProfiles.countDocuments(readyFilter),
    ]);
    const profiles = await this.ekycProfiles
      .find(onlyReady ? readyFilter : filter)
      .sort({ submittedAt: -1, updatedAt: -1, id: 1 })
      .limit(limit)
      .select(
        'id fullName citizenIdMasked status livenessResult faceMatchScore expiryDate reviewerId submittedAt version',
      )
      .lean()
      .exec();

    const evaluated = profiles.map((p) => ({
      profile: p,
      assessment: this.evaluateEkycReadiness(p, ctx.user.id),
    }));

    const filtered = onlyReady
      ? evaluated.filter((item) => item.assessment.readyToApprove)
      : evaluated;

    ctx.ekycSnapshot = filtered.map(({ profile }) => profile.id);
    const llmItems = filtered.map(({ profile, assessment }, index) => {
      this.context.pushUniqueCard(ctx, {
        kind: 'ekyc',
        id: profile.id,
        title: profile.fullName || `Hồ sơ eKYC ${profile.id.slice(0, 12)}`,
        subtitle: `CCCD: ${profile.citizenIdMasked ?? '—'} · Khớp mặt: ${
          assessment.faceMatchScore !== null
            ? `${assessment.faceMatchScore.toFixed(1)}%`
            : '—'
        }`,
        href: `/ekyc-reviews/${profile.id}`,
        badges: [
          {
            label: assessment.readyToApprove
              ? 'Đạt chuẩn máy'
              : 'Cần soi ảnh thủ công',
            tone: assessment.readyToApprove ? 'success' : 'warning',
          },
          {
            label: assessment.livenessPassed
              ? 'Liveness OK'
              : 'Liveness chưa đạt',
            tone: assessment.livenessPassed ? 'success' : 'danger',
          },
          ...assessment.reasons.map((label) => ({
            label,
            tone: 'warning' as const,
          })),
        ],
      });

      return {
        alias: `eKYC-${index + 1}`,
        id: profile.id,
        livenessPassed: assessment.livenessPassed,
        faceMatchScore: assessment.faceMatchScore,
        notExpired: assessment.notExpired,
        lockedByOther: assessment.lockedByOther,
        readiness: assessment.readyToApprove
          ? 'READY_TO_APPROVE'
          : 'NEEDS_MANUAL_CHECK',
        blockingReasons: assessment.reasons,
        version: profile.version,
      };
    });

    return {
      totalPending,
      readyCount,
      manualCheckCount: Math.max(0, totalPending - readyCount),
      returnedCount: llmItems.length,
      hasMore: (onlyReady ? readyCount : totalPending) > llmItems.length,
      items: llmItems,
    };
  }

  readyFilter(actorId: string) {
    const today = new Date(vietnamDateStart());
    return {
      status: 'SUBMITTED',
      livenessResult: true,
      faceMatchScore: { $gte: MIN_EKYC_FACE_MATCH_SCORE, $lte: 100 },
      expiryDate: { $gte: today },
      reviewerId: { $in: [null, actorId] },
    };
  }

  evaluateEkycReadiness(
    profile: {
      status?: unknown;
      livenessResult?: boolean | null;
      faceMatchScore?: unknown;
      expiryDate?: Date | string | null;
      reviewerId?: string | null;
    },
    actorUserId: string,
  ): EkycReadinessAssessment {
    const reasons: string[] = [];
    const faceMatchScore = toFiniteNumber(profile.faceMatchScore);
    const livenessPassed = profile.livenessResult === true;
    const expiryMs = profile.expiryDate
      ? new Date(profile.expiryDate).getTime()
      : NaN;
    const notExpired =
      Number.isFinite(expiryMs) && expiryMs >= vietnamDateStart();
    const lockedByOther = Boolean(
      profile.reviewerId && String(profile.reviewerId) !== actorUserId,
    );

    if (String(profile.status) !== 'SUBMITTED') {
      reasons.push(
        `Trạng thái hiện tại là ${String(profile.status)} (không phải SUBMITTED)`,
      );
    }
    if (!livenessPassed) {
      reasons.push('Chưa đạt kiểm tra người thật (liveness)');
    }
    if (faceMatchScore !== null && faceMatchScore > 100)
      reasons.push('Điểm khớp khuôn mặt không hợp lệ');
    if (faceMatchScore === null || faceMatchScore < MIN_EKYC_FACE_MATCH_SCORE) {
      reasons.push(
        faceMatchScore === null
          ? 'Chưa có điểm khớp khuôn mặt'
          : `Điểm khớp khuôn mặt thấp (${faceMatchScore.toFixed(1)}% < ${MIN_EKYC_FACE_MATCH_SCORE}%)`,
      );
    }
    if (!notExpired) {
      reasons.push(
        Number.isFinite(expiryMs)
          ? 'Giấy tờ tùy thân đã hết hạn'
          : 'Chưa xác minh ngày hết hạn',
      );
    }
    if (lockedByOther) {
      reasons.push('Đang có cán bộ khác nhận xử lý');
    }

    return {
      readyToApprove: reasons.length === 0,
      reasons,
      faceMatchScore,
      livenessPassed,
      notExpired,
      lockedByOther,
    };
  }
}
