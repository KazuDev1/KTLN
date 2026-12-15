import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { requireReviewer } from '@common/security/review-permissions';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { EkycService } from '@modules/ekyc/ekyc.service';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { LoanService } from '@modules/loan/loan.service';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { AiCopilotActionExecuteResult } from './ai-copilot.types';
import { CopilotToolContextService } from './copilot-tool-context.service';
import { DEFAULT_EKYC_APPROVE_REASON } from './copilot-tool-support';
import { CopilotVerificationQueriesService } from './copilot-verification-queries.service';
@Injectable()
export class CopilotConfirmationService {
  private readonly logger = new Logger(CopilotConfirmationService.name);
  constructor(
    private readonly context: CopilotToolContextService,
    @Inject(EkycService)
    @Optional()
    private readonly ekycService: EkycService | undefined,
    @InjectModel(EkycProfile.name)
    private readonly ekycProfiles: Model<EkycProfile>,
    private readonly copilotVerificationQueries: CopilotVerificationQueriesService,
    @Inject(LoanService)
    @Optional()
    private readonly loanService: LoanService | undefined,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
  ) {}

  async cancelAction(user: AuthenticatedUser, token: string) {
    const result = await this.context.pendingStore.deleteOne({
      _id: this.context.tokenKey(token),
      actorUserId: user.id,
    });
    return { cancelled: result.deletedCount === 1 };
  }

  async executeConfirmedAction(
    user: AuthenticatedUser,
    actionToken: string,
    overrideReason?: string,
    selectedIds?: string[],
  ): Promise<AiCopilotActionExecuteResult> {
    const key = {
      _id: this.context.tokenKey(actionToken),
      actorUserId: user.id,
    };
    const entry = await this.context.pendingStore.findOne({
      ...key,
      expiresAt: { $gt: new Date() },
    });
    if (!entry) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Đề xuất thao tác đã hết hạn hoặc không còn tồn tại.',
      });
    }
    const payload = entry.payload;
    // The confirmation request carries the current role policy, not the one
    // in force when the proposal was created. Check before claiming the token.
    if (payload.kind === 'ekyc_decision') requireReviewer(user, 'decideEkyc');
    else if (payload.kind === 'loan_decision')
      requireReviewer(user, 'decideLoan');
    else this.context.assertCanBatchApproveLoans(user);
    const allowed =
      payload.kind === 'ekyc_decision'
        ? payload.items.map((i) => i.profileId)
        : payload.kind === 'loan_batch_approve'
          ? payload.loanIds
          : [payload.loanId];
    const selected = new Set(selectedIds ?? allowed);
    if (
      !selected.size ||
      (selectedIds && selected.size !== selectedIds.length) ||
      [...selected].some((id) => !allowed.includes(id))
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Danh sách chọn nằm ngoài đề xuất hoặc bị trùng.',
      });
    }
    // Only one process can consume the token after the selection is validated.
    const claim = await this.context.pendingStore.deleteOne({
      ...key,
      expiresAt: { $gt: new Date() },
    });
    if (!claim.deletedCount)
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Đề xuất đã hết hạn, bị hủy hoặc đã được xác nhận.',
      });
    const succeededIds: string[] = [];
    const failedItems: Array<{ id: string; message: string }> = [];

    if (payload.kind === 'ekyc_decision') {
      if (!this.ekycService) {
        throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
          message: 'EkycService hiện không khả dụng.',
        });
      }
      const effectiveReason =
        payload.action === 'APPROVE'
          ? DEFAULT_EKYC_APPROVE_REASON
          : overrideReason?.trim() || payload.reason;
      if (payload.action === 'REJECT' && effectiveReason.length < 5) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: 'Lý do từ chối cần tối thiểu 5 ký tự.',
        });
      }

      for (const item of payload.items) {
        if (!selected.has(item.profileId)) continue;
        try {
          if (payload.action === 'APPROVE') {
            const fresh = await this.ekycProfiles
              .findOne({ id: item.profileId })
              .select(
                'status livenessResult faceMatchScore expiryDate reviewerId',
              )
              .lean()
              .exec();
            if (!fresh) {
              failedItems.push({
                id: item.profileId,
                message: 'Không tìm thấy hồ sơ eKYC.',
              });
              continue;
            }
            const readiness =
              this.copilotVerificationQueries.evaluateEkycReadiness(
                fresh,
                user.id,
              );
            if (!readiness.readyToApprove) {
              failedItems.push({
                id: item.profileId,
                message: `Không đủ chuẩn duyệt nhanh: ${readiness.reasons.join('; ')}`,
              });
              continue;
            }
          }
          await this.ekycService.decide(item.profileId, user, {
            action: payload.action,
            expectedVersion: item.expectedVersion,
            reason: effectiveReason,
          });
          succeededIds.push(item.profileId);
        } catch (err) {
          failedItems.push({
            id: item.profileId,
            message:
              err instanceof Error
                ? err.message
                : 'Xung đột phiên bản hoặc lỗi xử lý.',
          });
        }
      }
    } else if (payload.kind === 'loan_decision') {
      if (!this.loanService) {
        throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
          message: 'LoanService hiện không khả dụng.',
        });
      }
      const effectiveReason = overrideReason?.trim() || payload.reason || '';
      if (payload.action === 'REJECT' && effectiveReason.length < 5) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: 'Lý do từ chối cần tối thiểu 5 ký tự.',
        });
      }
      try {
        if (payload.action === 'APPROVE') {
          await this.loanService.approveLoan(payload.loanId, user);
        } else {
          await this.loanService.rejectLoan(
            payload.loanId,
            user,
            effectiveReason,
          );
        }
        succeededIds.push(payload.loanId);
      } catch (err) {
        failedItems.push({
          id: payload.loanId,
          message:
            err instanceof Error ? err.message : 'Không thể xử lý khoản vay.',
        });
      }
    } else if (payload.kind === 'loan_batch_approve') {
      if (!this.loanService) {
        throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
          message: 'LoanService hiện không khả dụng.',
        });
      }
      const batchResult = await this.loanService.approveBatchByPolicy(
        payload.loanIds.filter((id) => selected.has(id)),
        payload.policyVersion,
        user.id,
      );
      succeededIds.push(...batchResult.approvedIds);
      for (const failedId of batchResult.failedIds) {
        failedItems.push({
          id: failedId,
          message: 'Xử lý khoản vay trong lô thất bại.',
        });
      }
      for (const skippedId of batchResult.skippedIds) {
        failedItems.push({
          id: skippedId,
          message: 'Hồ sơ không còn đủ điều kiện tại thời điểm thực thi.',
        });
      }
    }

    await this.auditLogs
      .create({
        action: 'AI_COPILOT_ACTION_EXECUTED',
        actorUserId: user.id,
        result:
          failedItems.length === 0
            ? 'SUCCESS'
            : succeededIds.length
              ? 'PARTIAL'
              : 'FAILED',
        targetId: succeededIds[0] ?? 'batch',
        targetType: 'AI_COPILOT_ACTION',
        metadata: {
          kind: payload.kind,
          succeededIds,
          failedCount: failedItems.length,
          failedIds: failedItems.map((i) => i.id),
          selectedIds: [...selected],
        },
      })
      .catch(() => {
        this.logger.warn(
          'Failed to persist AI_COPILOT_ACTION_EXECUTED audit log',
        );
      });

    const ok = succeededIds.length > 0 && failedItems.length === 0;
    const summary =
      failedItems.length === 0
        ? `Đã thực thi thành công ${succeededIds.length} mục.`
        : succeededIds.length > 0
          ? `Thành công ${succeededIds.length} mục, không thành công ${failedItems.length} mục.`
          : `Không thể thực thi (${failedItems[0]?.message ?? 'lỗi nghiệp vụ'}).`;

    return {
      ok,
      kind: payload.kind,
      executedAt: new Date().toISOString(),
      summary,
      succeededIds,
      failedItems,
    };
  }
}
