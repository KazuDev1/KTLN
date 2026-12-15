import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Permission } from '@common/constants/permission.constant';
import { reviewPermissions } from '@common/security/review-permissions';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { Role } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { LoanService } from './loan.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { createLogger } from '@common/logger';
import { StaffFinancialActionDto } from '@common/dto/staff-financial-action.dto';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import {
  RejectLoanDto,
  StaffLoanReviewQueryDto,
} from './dto/staff-loan-review.dto';
import { FundingLifecycleService } from './funding-lifecycle.service';
import { LOAN_AUTO_APPROVAL_BATCH_LIMIT } from './loan-decision.policy';

class ExtendFundingDto {
  @IsInt()
  @Min(1)
  @Max(365)
  additionalDays!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason!: string;
}

class CancelFundingDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason!: string;
}

class SaveAutoApprovalSettingsDto {
  @IsObject()
  value!: Record<string, unknown>;
}

class ConfirmAutoApprovalBatchDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(LOAN_AUTO_APPROVAL_BATCH_LIMIT)
  @ArrayUnique()
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(128, { each: true })
  loanIds!: string[];

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  policyVersion!: string;
}

class RefreshAiRecommendationsDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  limit?: number;

  @IsOptional()
  @IsBoolean()
  force?: boolean;
}

@ApiBearerAuth()
@ApiTags('Staff Loans')
@StaffOnly()
@Permissions(Permission.FINANCIAL_DATA_READ)
@Controller({ path: 'staff/loans', version: '1' })
export class StaffLoanController {
  private readonly logger = createLogger(StaffLoanController.name);

  constructor(
    private readonly service: LoanService,
    private readonly fundingLifecycle: FundingLifecycleService,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
  ) {}

  @Put('auto-approval-settings')
  @Roles(Role.ADMIN)
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  saveAutoApprovalSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: SaveAutoApprovalSettingsDto,
  ) {
    return this.service.saveAutoApprovalSettings(body.value, user.id);
  }

  @Get('auto-approval-batch')
  @Roles(Role.ADMIN)
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  previewAutoApprovalBatch() {
    return this.service.previewAutoApprovalBatch();
  }

  @Post('auto-approval-batch')
  @Roles(Role.ADMIN)
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  approveBatch(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: ConfirmAutoApprovalBatchDto,
  ) {
    return this.service.approveBatchByPolicy(
      body.loanIds,
      body.policyVersion,
      user.id,
    );
  }

  @Get('review')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  getReviewableLoans(@Query() query: StaffLoanReviewQueryDto) {
    return this.service.getReviewableLoans(query);
  }

  @Get('review/summary')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  getReviewSummary() {
    return this.service.getLoanReviewSummary();
  }

  @Get(':id/review')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  getLoanReviewDetail(
    @Param('id') loanId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.getLoanReviewDetail(loanId, user);
  }

  @Post('ai-recommendation/refresh-pending')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  refreshPendingAiRecommendations(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body?: RefreshAiRecommendationsDto,
  ) {
    return this.service.refreshPendingAiRecommendations(user.id, body);
  }

  /** Reuses a completed result or starts an idempotent asynchronous retry. */
  @Post(':id/risk-assessment')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  requestRiskAssessment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
  ) {
    return this.service.requestAiRiskAssessment(loanId, user);
  }

  @Post(':id/ai-recommendation')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  regenerateAiRecommendation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
  ) {
    return this.service.regenerateAiRecommendation(loanId, user.id);
  }

  @Post(':id/approve')
  @Permissions(...reviewPermissions.decideLoan)
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  approveLoan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
  ) {
    return this.service.approveLoan(loanId, user);
  }

  @Post(':id/reject')
  @Permissions(...reviewPermissions.decideLoan)
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  rejectLoan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
    @Body() reason: RejectLoanDto,
  ) {
    return this.service.rejectLoan(loanId, user, reason);
  }

  @Post(':id/open-funding')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  openFunding(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
  ) {
    return this.service.openFunding(loanId, user.id);
  }

  @Post(':id/extend-funding')
  @Permissions(Permission.FINANCIAL_ORCHESTRATION)
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  extendFunding(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
    @Body() input: ExtendFundingDto,
  ) {
    return this.fundingLifecycle.extendFunding(
      loanId,
      input.additionalDays,
      input.reason,
      user.id,
    );
  }

  @Post(':id/cancel-funding')
  @Permissions(Permission.FINANCIAL_ORCHESTRATION)
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  cancelFunding(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
    @Body() input: CancelFundingDto,
  ) {
    return this.fundingLifecycle.cancelFunding(loanId, user.id, input.reason);
  }

  @Post(':id/financial-orchestration')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  @Permissions(Permission.FINANCIAL_ORCHESTRATION)
  @SecurityRateLimit({
    identifiers: ['user', 'param.id'],
    key: 'staff-loan-financial-orchestration',
    limit: 6,
    ttlSeconds: 300,
  })
  orchestrateFinancialFlow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
    @Body() input: StaffFinancialActionDto,
  ) {
    return this.runFinancialAction(
      'LOAN_FINANCIAL_ORCHESTRATION_REQUESTED',
      user.id,
      loanId,
      input.reason,
      () => this.service.orchestrateFundedLoan(loanId, user.id),
    );
  }

  @Post(':id/approve-disbursement')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  @Permissions(Permission.DISBURSEMENT_APPROVE)
  @SecurityRateLimit({
    identifiers: ['user', 'param.id'],
    key: 'staff-disbursement-approve',
    limit: 4,
    ttlSeconds: 900,
  })
  approveDisbursement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
    @Body() input: StaffFinancialActionDto,
  ) {
    return this.runFinancialAction(
      'DISBURSEMENT_APPROVAL_REQUESTED',
      user.id,
      loanId,
      input.reason,
      async () => {
        await this.service.approveDisbursement(loanId, user.id);
        return {};
      },
    );
  }

  @Post(':id/retry-disbursement')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  @Permissions(Permission.DISBURSEMENT_RETRY)
  @SecurityRateLimit({
    identifiers: ['user', 'param.id'],
    key: 'staff-disbursement-retry',
    limit: 6,
    ttlSeconds: 300,
  })
  retryDisbursement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') loanId: string,
    @Body() input: StaffFinancialActionDto,
  ) {
    return this.runFinancialAction(
      'DISBURSEMENT_RETRY_REQUESTED',
      user.id,
      loanId,
      input.reason,
      () => this.service.retryDisbursement(loanId, user.id),
    );
  }

  private async runFinancialAction<T extends { status?: string }>(
    action: string,
    actorUserId: string,
    loanId: string,
    reason: string,
    operation: () => Promise<T>,
  ) {
    const correlationId = randomUUID();
    try {
      const result = await operation();
      await this.recordFinancialAction({
        action,
        actorUserId,
        correlationId,
        reason,
        result: 'SUCCESS',
        resourceStatus: result?.status ?? null,
        targetId: loanId,
      });
      return result;
    } catch (error) {
      await this.recordFinancialAction({
        action,
        actorUserId,
        correlationId,
        reason,
        result: 'FAILED',
        resourceStatus: null,
        targetId: loanId,
      });
      throw error;
    }
  }

  private async recordFinancialAction(input: {
    action: string;
    actorUserId: string;
    correlationId: string;
    reason: string;
    result: 'SUCCESS' | 'FAILED';
    resourceStatus: string | null;
    targetId: string;
  }) {
    try {
      await this.auditLogs.create({
        action: input.action,
        actorUserId: input.actorUserId,
        correlationId: input.correlationId,
        metadata: {
          reason: input.reason,
          resourceStatus: input.resourceStatus,
        },
        result: input.result,
        targetId: input.targetId,
        targetType: 'LOAN',
      });
    } catch {
      this.logger.error('Financial action audit delivery failed');
    }
  }
}
