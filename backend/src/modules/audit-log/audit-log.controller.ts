import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { AuditLogService } from './audit-log.service';
import { AuditLogQueryDto } from './audit-log-query.dto';

@ApiBearerAuth()
@ApiTags('Staff Audit Logs')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Permissions(Permission.SYSTEM_CONFIG_MANAGE)
@Controller({ path: 'staff/audit-logs', version: '1' })
export class AuditLogController {
  constructor(private readonly service: AuditLogService) {}

  @Get()
  @ApiOperation({ summary: 'Paginated audit trail with filters and summary' })
  list(@Query() query: AuditLogQueryDto) {
    return this.service.list(query);
  }
}
