import { Permission } from '@common/constants/permission.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import type {
  AiToolCall,
  AiToolDefinition,
} from '@modules/ai-platform/ai-platform.types';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { CopilotInsightsService } from './ai-copilot-insights.service';
import { CopilotKnowledgeService } from './ai-copilot-knowledge.service';
import type {
  AiChatRecentEntityRef,
  AiCopilotActionExecuteResult,
} from './ai-copilot.types';
import { buildToolCatalog } from './ai-tool-catalog';
import { CopilotConfirmationService } from './copilot-confirmation.service';
import { CopilotLoanQueriesService } from './copilot-loan-queries.service';
import { CopilotProposalsService } from './copilot-proposals.service';
import { CopilotToolContextService } from './copilot-tool-context.service';
import {
  type CopilotExecutionContext,
  TOOL_LABELS,
} from './copilot-tool-support';
import { CopilotVerificationQueriesService } from './copilot-verification-queries.service';
export { type CopilotExecutionContext } from './copilot-tool-support';

/**
 * Provides RBAC-scoped read queries, 0-PII redaction for external LLMs,
 * side-channel UI entity cards, and single-use confirmed action execution.
 */
@Injectable()
export class AiCopilotToolsService {
  private readonly logger = new Logger(AiCopilotToolsService.name);

  constructor(
    private readonly context: CopilotToolContextService,
    private readonly copilotLoanQueries: CopilotLoanQueriesService,
    private readonly copilotVerificationQueries: CopilotVerificationQueriesService,
    private readonly copilotProposals: CopilotProposalsService,
    private readonly copilotConfirmation: CopilotConfirmationService,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    @Optional() private readonly insights?: CopilotInsightsService,
    @Optional() private readonly knowledge?: CopilotKnowledgeService,
  ) {}

  createExecutionContext(
    user: AuthenticatedUser,
    recentEntities: AiChatRecentEntityRef[] = [],
  ): CopilotExecutionContext {
    return {
      user,
      recentEntities,
      cards: [],
      pendingActions: [],
      toolSteps: [],
      reports: [],
      citations: [],
    };
  }

  getAvailableToolsForUser(user: AuthenticatedUser): AiToolDefinition[] {
    return buildToolCatalog(user, {
      hasStaffRole: this.context.hasStaffRole.bind(this.context),
      hasPermission: this.context.hasPermission.bind(this.context),
      knowledge: Boolean(this.knowledge),
      insights: Boolean(this.insights),
    });
  }

  async executeToolCall(
    ctx: CopilotExecutionContext,
    toolCall: AiToolCall,
  ): Promise<unknown> {
    if (
      !this.getAvailableToolsForUser(ctx.user).some(
        (t) => t.name === toolCall.name,
      )
    )
      return {
        error: true,
        message: 'Công cụ không khả dụng với quyền hiện tại.',
      };
    const finance = this.context.hasPermission(
      ctx.user,
      Permission.FINANCIAL_DATA_READ,
    );
    const ekyc = this.context.hasPermission(ctx.user, Permission.USER_READ);
    const label = TOOL_LABELS[toolCall.name] ?? toolCall.name;
    ctx.progress?.(label);
    if (!ctx.toolSteps.includes(label)) {
      ctx.toolSteps.push(label);
    }

    try {
      switch (toolCall.name) {
        case 'search_handbook': {
          const hits = await this.knowledge!.search(
            typeof toolCall.args.query === 'string'
              ? toolCall.args.query.slice(0, 500)
              : '',
            finance,
            ekyc,
            this.context.hasPermission(
              ctx.user,
              Permission.SYSTEM_CONFIG_MANAGE,
            ),
          );
          for (const hit of hits)
            if (
              !ctx.citations.some(
                (c) =>
                  c.title === hit.title &&
                  c.section === hit.section &&
                  c.version === hit.version,
              )
            )
              ctx.citations.push(hit);
          return { sources: ctx.citations };
        }
        case 'staff_report': {
          const args = { ...toolCall.args };
          if (args.kind === 'portfolio') {
            if (!ekyc)
              return { error: true, message: 'Cần quyền xem khách hàng.' };
            const customer = /^\/(investors|borrowers)\/([a-z\d_-]+)$/i.exec(
              ctx.route ?? '',
            );
            if (customer && !args.userId) {
              args.userId = customer[2];
              args.customerType =
                customer[1] === 'investors' ? 'investor' : 'borrower';
            }
          }
          const report = await this.insights!.report(args, finance, ekyc);
          ctx.reports.push(report);
          return {
            ...report,
            links: undefined,
            rows: report.rows.slice(0, 60),
            totalRows: report.rows.length,
          };
        }
        case 'get_high_risk_loans':
          return await this.runGetHighRiskLoans(ctx, toolCall.args);
        case 'get_loan_detail':
          return await this.runGetLoanDetail(ctx, toolCall.args);
        case 'list_contracts_status':
          return await this.runListContracts(ctx, toolCall.args);
        case 'list_pending_ekyc':
          return await this.runListPendingEkyc(ctx, toolCall.args);
        case 'preview_auto_approval_loans':
          return await this.runPreviewAutoApprovalLoans(ctx);
        case 'propose_ekyc_decision':
          return await this.runProposeEkycDecision(ctx, toolCall.args);
        case 'propose_loan_decision':
          return await this.runProposeLoanDecision(ctx, toolCall.args);
        case 'propose_approve_loan_batch':
          return await this.runProposeLoanBatch(ctx, toolCall.args);
        default:
          return {
            error: true,
            message: `Công cụ "${toolCall.name}" không được hỗ trợ.`,
          };
      }
    } catch (err) {
      if (err instanceof AppException) {
        return { error: true, message: err.message };
      }
      this.logger.warn({
        event: 'copilot.tool_failed',
        code: 'TOOL_EXECUTION_FAILED',
      });
      return {
        error: true,
        message: 'Không thể hoàn tất tra cứu dữ liệu lúc này.',
      };
    }
  }

  private runGetHighRiskLoans(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    return this.copilotLoanQueries.runGetHighRiskLoans(ctx, args);
  }

  private runGetLoanDetail(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    return this.copilotLoanQueries.runGetLoanDetail(ctx, args);
  }

  private runListContracts(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    return this.copilotVerificationQueries.runListContracts(ctx, args);
  }

  private runListPendingEkyc(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    return this.copilotVerificationQueries.runListPendingEkyc(ctx, args);
  }

  private runPreviewAutoApprovalLoans(ctx: CopilotExecutionContext) {
    return this.copilotLoanQueries.runPreviewAutoApprovalLoans(ctx);
  }

  private runProposeEkycDecision(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    return this.copilotProposals.runProposeEkycDecision(ctx, args);
  }

  private runProposeLoanDecision(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    return this.copilotProposals.runProposeLoanDecision(ctx, args);
  }

  private runProposeLoanBatch(
    ctx: CopilotExecutionContext,
    args: Record<string, unknown>,
  ) {
    return this.copilotProposals.runProposeLoanBatch(ctx, args);
  }

  async feedback(
    user: AuthenticatedUser,
    messageId: string,
    rating: 'up' | 'down',
  ) {
    await this.auditLogs.create({
      action: 'AI_COPILOT_FEEDBACK',
      actorUserId: user.id,
      targetId: messageId,
      targetType: 'AI_COPILOT_MESSAGE',
      result: 'SUCCESS',
      metadata: { rating },
    });
    return { ok: true };
  }

  cancelAction(user: AuthenticatedUser, token: string) {
    return this.copilotConfirmation.cancelAction(user, token);
  }

  executeConfirmedAction(
    user: AuthenticatedUser,
    actionToken: string,
    overrideReason?: string,
    selectedIds?: string[],
  ): Promise<AiCopilotActionExecuteResult> {
    return this.copilotConfirmation.executeConfirmedAction(
      user,
      actionToken,
      overrideReason,
      selectedIds,
    );
  }
}
