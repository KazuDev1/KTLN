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
import { PaymentService } from './payment.service';
import { PaymentStaffQueryDto } from './dto/payment-staff-query.dto';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { createLogger } from '@common/logger';
import { StaffFinancialActionDto } from '@common/dto/staff-financial-action.dto';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';

@ApiBearerAuth()
@ApiTags('Staff Payments')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Controller({ path: 'staff/payments', version: '1' })
export class PaymentStaffController {
  private readonly logger = createLogger(PaymentStaffController.name);

  constructor(
    private readonly service: PaymentService,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
  ) {}

  @Get()
  @Permissions(Permission.FINANCIAL_DATA_READ)
  @ApiOperation({
    summary: 'Platform-wide payment and repayment oversight list',
  })
  list(@Query() query: PaymentStaffQueryDto) {
    return this.service.listForStaff(query);
  }

  @Post(':paymentId/retry-investor-return')
  @Permissions(Permission.INVESTOR_RETURN_RECONCILE)
  @SecurityRateLimit({ identifiers: ['user', 'param.paymentId'], key: 'staff-investor-return-retry', limit: 6, ttlSeconds: 300 })
  retryInvestorReturn(
    @CurrentUser() user: AuthenticatedUser,
    @Param('paymentId') paymentId: string,
    @Body() input: StaffFinancialActionDto,
  ) {
    return this.runFinancialAction(
      'INVESTOR_RETURN_RETRY_REQUESTED',
      user.id,
      'PAYMENT',
      paymentId,
      input.reason,
      () => this.service.retryInvestorReturn(paymentId),
    );
  }

  @Post(':repaymentId/reconcile-investor-returns')
  @Permissions(Permission.INVESTOR_RETURN_RECONCILE)
  @SecurityRateLimit({ identifiers: ['user', 'param.repaymentId'], key: 'staff-investor-return-reconcile', limit: 6, ttlSeconds: 300 })
  reconcileInvestorReturns(
    @CurrentUser() user: AuthenticatedUser,
    @Param('repaymentId') repaymentId: string,
    @Body() input: StaffFinancialActionDto,
  ) {
    return this.runFinancialAction(
      'INVESTOR_RETURN_RECONCILIATION_REQUESTED',
      user.id,
      'PAYMENT',
      repaymentId,
      input.reason,
      () => this.service.reconcileRepayment(repaymentId),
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
