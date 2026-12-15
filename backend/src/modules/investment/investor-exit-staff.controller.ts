import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { StaffFinancialActionDto } from '@common/dto/staff-financial-action.dto';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { InvestorExitService } from './investor-exit.service';
import type { InvestorExitStatus } from './schemas/investor-exit-request.schema';

@ApiBearerAuth()
@ApiTags('Staff Investor Exits')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Controller({ path: 'staff/investment-exits', version: '1' })
export class InvestorExitStaffController {
  constructor(
    private readonly exits: InvestorExitService,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
  ) {}

  @Get()
  @Permissions(Permission.FINANCIAL_DATA_READ)
  list(@Query('status') status?: InvestorExitStatus) {
    return this.exits.listForStaff(status);
  }

  @Get(':exitRequestId')
  @Permissions(Permission.FINANCIAL_DATA_READ)
  detail(@Param('exitRequestId') exitRequestId: string) {
    return this.exits.detailForStaff(exitRequestId);
  }

  @Post(':exitRequestId/reconcile')
  @Permissions(Permission.FINANCIAL_ORCHESTRATION)
  @SecurityRateLimit({
    identifiers: ['user', 'param.exitRequestId'],
    key: 'staff-investor-exit-reconcile',
    limit: 5,
    ttlSeconds: 300,
  })
  async reconcile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('exitRequestId') exitRequestId: string,
    @Body() input: StaffFinancialActionDto,
  ) {
    try {
      const result = await this.exits.reconcileForStaff(exitRequestId);
      await this.auditLogs
        .create({
          action: 'INVESTMENT_EXIT_RECONCILED',
          actorUserId: user.id,
          correlationId: `${exitRequestId}:${Date.now()}`,
          metadata: { reason: input.reason, result: 'SUCCESS' },
          result: 'SUCCESS',
          targetId: exitRequestId,
          targetType: 'INVESTOR_EXIT_REQUEST',
        })
        .catch(() => undefined);
      return result;
    } catch (error) {
      await this.auditLogs
        .create({
          action: 'INVESTMENT_EXIT_RECONCILED',
          actorUserId: user.id,
          correlationId: `${exitRequestId}:${Date.now()}`,
          metadata: { reason: input.reason, result: 'FAILED' },
          result: 'FAILED',
          targetId: exitRequestId,
          targetType: 'INVESTOR_EXIT_REQUEST',
        })
        .catch(() => undefined);
      throw error;
    }
  }
}
