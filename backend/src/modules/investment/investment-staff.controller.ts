import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { InvestmentService } from './investment.service';
import { InvestmentStaffQueryDto } from './dto/investment-staff-query.dto';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { createLogger } from '@common/logger';
import { StaffFinancialActionDto } from '@common/dto/staff-financial-action.dto';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { FundingLifecycleService } from '@modules/loan/funding-lifecycle.service';

@ApiBearerAuth()
@ApiTags('Staff Investments')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Controller({ path: 'staff/investments', version: '1' })
export class InvestmentStaffController {
  private readonly logger = createLogger(InvestmentStaffController.name);

  constructor(
    private readonly service: InvestmentService,
    private readonly fundingLifecycle: FundingLifecycleService,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
  ) {}

  @Get()
  @Permissions(Permission.FINANCIAL_DATA_READ)
  @ApiOperation({
    summary: 'Platform-wide investment list with funding progress summary',
  })
  list(@Query() query: InvestmentStaffQueryDto) {
    return this.service.listForStaff(query);
  }

  @Post('loans/:loanId/financial-orchestration')
  @Permissions(Permission.FINANCIAL_ORCHESTRATION)
  @SecurityRateLimit({ identifiers: ['user', 'param.loanId'], key: 'staff-financial-orchestration', limit: 6, ttlSeconds: 300 })
  retryFundedOrchestration(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Body() input: StaffFinancialActionDto,
  ) {
    return this.runFinancialAction(
      'FUNDED_LOAN_ORCHESTRATION_RETRIED',
      user.id,
      'LOAN',
      loanId,
      input.reason,
      () => this.service.retryFundedOrchestration(loanId, user.id),
    );
  }

  @Post(':investmentId/refund')
  @Permissions(Permission.INVESTMENT_REFUND)
  @SecurityRateLimit({ identifiers: ['user', 'param.investmentId'], key: 'staff-investment-refund', limit: 4, ttlSeconds: 900 })
  refund(
    @CurrentUser() user: AuthenticatedUser,
    @Param('investmentId') investmentId: string,
    @Body() input: StaffFinancialActionDto,
  ) {
    return this.runFinancialAction(
      'INVESTMENT_REFUND_REQUESTED',
      user.id,
      'INVESTMENT',
      investmentId,
      input.reason,
      () => this.service.refund(investmentId, user.id),
    );
  }

  @Post('refund-batches/:batchId/retry')
  @Permissions(Permission.FUNDING_REFUND_RETRY)
  @SecurityRateLimit({ identifiers: ['user', 'param.batchId'], key: 'staff-refund-batch-retry', limit: 6, ttlSeconds: 300 })
  retryRefundBatch(
    @CurrentUser() user: AuthenticatedUser,
    @Param('batchId') batchId: string,
  ) {
    return this.fundingLifecycle.retryRefundBatch(batchId, user.id);
  }

  @Post(':investmentId/retry-funding')
  @Permissions(Permission.FUNDING_RETRY)
  @SecurityRateLimit({ identifiers: ['user', 'param.investmentId'], key: 'staff-investment-funding-retry', limit: 6, ttlSeconds: 300 })
  retryFunding(
    @CurrentUser() user: AuthenticatedUser,
    @Param('investmentId') investmentId: string,
    @Body() input: StaffFinancialActionDto,
  ) {
    return this.runFinancialAction(
      'INVESTMENT_FUNDING_RETRIED',
      user.id,
      'INVESTMENT',
      investmentId,
      input.reason,
      () => this.service.retryFunding(investmentId, user.id),
    );
  }

  private async runFinancialAction<T extends { status?: string }>(
    action: string,
    actorUserId: string,
    targetType: string,
    targetId: string,
    reason: string,
    operation: () => Promise<T>,
  ) {
    const correlationId = randomUUID();
    try {
      const result = await operation();
      await this.recordAction({
        action,
        actorUserId,
        correlationId,
        reason,
        result: 'SUCCESS',
        resourceStatus: result?.status ?? null,
        targetId,
        targetType,
      });
      return result;
    } catch (error) {
      await this.recordAction({
        action,
        actorUserId,
        correlationId,
        reason,
        result: 'FAILED',
        resourceStatus: null,
        targetId,
        targetType,
      });
      throw error;
    }
  }

  private async recordAction(input: {
    action: string;
    actorUserId: string;
    correlationId: string;
    reason: string;
    result: 'SUCCESS' | 'FAILED';
    resourceStatus: string | null;
    targetId: string;
    targetType: string;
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
        targetType: input.targetType,
      });
    } catch {
      this.logger.error('Financial action audit delivery failed');
    }
  }
}
