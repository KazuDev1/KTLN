import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { StaffFinancialActionDto } from '@common/dto/staff-financial-action.dto';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { InvestorSettlementService } from './investor-settlement.service';

@ApiBearerAuth()
@ApiTags('Staff investor settlement oversight')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Controller({ path: 'staff/investor-settlement-requests', version: '1' })
export class InvestorSettlementStaffController {
  constructor(private readonly service: InvestorSettlementService) {}

  @Get()
  @Permissions(Permission.FINANCIAL_DATA_READ)
  list(@Query('status') status?: string) {
    return this.service.staffList(status);
  }

  @Get(':requestId')
  @Permissions(Permission.FINANCIAL_DATA_READ)
  detail(@Param('requestId') requestId: string) {
    return this.service.staffDetail(requestId);
  }

  @Post(':requestId/reconcile')
  @Permissions(Permission.INVESTOR_RETURN_RECONCILE)
  @SecurityRateLimit({
    identifiers: ['user', 'param.requestId'],
    key: 'staff-investor-settlement-reconcile',
    limit: 4,
    ttlSeconds: 300,
  })
  reconcile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId') requestId: string,
    @Body() input: StaffFinancialActionDto,
  ) {
    return this.service.staffReconcile(requestId, user.id, input.reason);
  }
}
