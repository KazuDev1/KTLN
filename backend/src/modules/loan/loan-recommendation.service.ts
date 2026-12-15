import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AiRecommendationService } from './ai-recommendation.service';
import { LoanAiContext } from './loan-ai-context';
import { Loan } from './schemas/loan.schema';
@Injectable()
export class LoanRecommendationService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @Inject(AiRecommendationService)
    @Optional()
    private readonly aiRecommendation: AiRecommendationService | undefined,
    private readonly aiContext: LoanAiContext,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
  ) {}

  async regenerateAiRecommendation(loanId: string, staffId: string) {
    const loan = await this.loans.findOne({ id: loanId }).lean().exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }
    if (
      loan.aiScoringStatus !== 'COMPLETED' ||
      loan.aiProbabilityOfDefault == null ||
      !loan.aiRiskLevel
    ) {
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Hồ sơ chưa hoàn tất chấm điểm AI định lượng.',
      });
    }
    if (
      !this.aiRecommendation ||
      !(await this.aiRecommendation.hasConfiguredKeys())
    ) {
      return {
        loanId: loan.id,
        aiRecommendation: loan.aiRecommendation ?? null,
        source: 'fallback' as const,
        configured: false,
        reason: 'NOT_CONFIGURED' as const,
      };
    }

    const ctx = await this.aiContext.buildRecommendationContextForLoan(loan);
    const generated = await this.aiRecommendation.generateRecommendation(ctx);

    if (generated.text) {
      await this.loans.updateOne(
        { id: loan.id },
        { $set: { aiRecommendation: generated.text } },
      );
      await this.auditLogs.create({
        action: 'AI_RECOMMENDATION_GENERATED',
        actorUserId: staffId,
        result: 'SUCCESS',
        targetId: String(loan._id ?? loan.id),
        targetType: 'LOAN',
        correlationId: loan.id,
        metadata: {
          source: generated.source,
          providerCode: generated.providerCode ?? generated.source,
          providerName: generated.providerName ?? null,
          model: generated.model ?? null,
          probabilityOfDefault: loan.aiProbabilityOfDefault,
          riskLevel: loan.aiRiskLevel,
        },
      });
    }

    return {
      loanId: loan.id,
      aiRecommendation: generated.text ?? loan.aiRecommendation ?? null,
      source: generated.source,
      providerCode: generated.providerCode ?? null,
      providerName: generated.providerName ?? null,
      model: generated.model ?? null,
      configured: true,
      reason: generated.reason ?? null,
    };
  }

  async refreshPendingAiRecommendations(
    staffId: string,
    options?: { limit?: number; force?: boolean },
  ) {
    const maxCount = Math.min(20, Math.max(1, Number(options?.limit ?? 10)));
    if (
      !this.aiRecommendation ||
      !(await this.aiRecommendation.hasConfiguredKeys())
    ) {
      return {
        configured: false,
        processed: 0,
        updated: 0,
        skipped: 0,
        failed: 0,
        quotaExceeded: false,
      };
    }

    const candidates = await this.loans
      .find({
        status: 'APPLICATION',
        applicationStep: { $in: ['RECEIVED', 'REVIEW'] },
        aiScoringStatus: 'COMPLETED',
        aiProbabilityOfDefault: { $ne: null },
        aiRiskLevel: { $ne: null },
      })
      .sort({ submittedAt: -1, createdAt: -1 })
      .limit(50)
      .lean()
      .exec();

    const force = Boolean(options?.force);
    const eligible: typeof candidates = [];
    let skipped = 0;

    for (const loan of candidates) {
      if (
        !force &&
        !this.aiRecommendation.isDefaultTemplateRecommendation(
          loan.aiRecommendation,
        )
      ) {
        skipped += 1;
        continue;
      }
      if (eligible.length < maxCount) {
        eligible.push(loan);
      }
    }

    let processed = 0;
    let updated = 0;
    let failed = 0;
    let quotaExceeded = false;

    for (let i = 0; i < eligible.length; i += 1) {
      if (i > 0) {
        await new Promise((resolve) => setTimeout(resolve, 450));
      }
      const loan = eligible[i];
      processed += 1;
      const ctx = await this.aiContext.buildRecommendationContextForLoan(loan);
      const generated = await this.aiRecommendation.generateRecommendation(ctx);

      if (generated.text) {
        await this.loans.updateOne(
          { id: loan.id },
          { $set: { aiRecommendation: generated.text } },
        );
        await this.auditLogs.create({
          action: 'AI_RECOMMENDATION_GENERATED',
          actorUserId: staffId,
          result: 'SUCCESS',
          targetId: String(loan._id ?? loan.id),
          targetType: 'LOAN',
          correlationId: loan.id,
          metadata: {
            source: generated.source,
            providerCode: generated.providerCode ?? generated.source,
            providerName: generated.providerName ?? null,
            model: generated.model ?? null,
            batch: true,
          },
        });
        updated += 1;
      } else {
        failed += 1;
        if (generated.reason === 'QUOTA_EXCEEDED') {
          quotaExceeded = true;
          break;
        }
      }
    }

    return {
      configured: true,
      processed,
      updated,
      skipped,
      failed,
      quotaExceeded,
    };
  }
}
