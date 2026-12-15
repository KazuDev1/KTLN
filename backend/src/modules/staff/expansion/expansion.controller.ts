import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import {
  CreateSupportDto,
  ExpansionQueryDto,
  UpdateSupportDto,
} from './expansion.dto';
import { ExpansionService } from './expansion.service';
import { acceptanceMode } from '@config/admin-acceptance';

@ApiBearerAuth()
@ApiTags('Staff Workspace')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Permissions(Permission.FINANCIAL_DATA_READ)
@Controller({ path: 'staff/workspace', version: '1' })
export class ExpansionController {
  constructor(private readonly service: ExpansionService) {}
  @Get('acceptance') acceptance() {
    const mode = acceptanceMode();
    return {
      mode,
      metadataWritesAllowed: mode !== 'read-only',
      workerStartupEnabled: mode === 'off',
    };
  }
  @Get('support/:id/history')
  @Permissions(Permission.SUPPORT_MANAGE)
  supportHistory(@Param('id') id: string, @Query() query: ExpansionQueryDto) {
    return this.service.history(id, query);
  }
  @Get('customers/:kind/:id')
  @Permissions(Permission.USER_READ)
  customer(@Param('kind') kind: string, @Param('id') id: string) {
    return this.service.customer(kind, id);
  }
  @Get('customers/:kind/:id/:section')
  @Permissions(Permission.USER_READ, Permission.FINANCIAL_DATA_READ)
  customerSection(
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Param('section') section: string,
    @Query() query: ExpansionQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.relations(
      kind,
      id,
      section,
      query,
      user.permissions.includes(Permission.SYSTEM_CONFIG_MANAGE),
    );
  }
  @Get('loans/:id/:section') loanSection(
    @Param('id') id: string,
    @Param('section') section: string,
    @Query() query: ExpansionQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.loanRelations(
      id,
      section,
      query,
      user.permissions.includes(Permission.SYSTEM_CONFIG_MANAGE),
    );
  }
  @Get('support')
  @Permissions(Permission.SUPPORT_MANAGE)
  support(@Query() query: ExpansionQueryDto) {
    return this.service.support(query);
  }
  @Get('support/:id')
  @Permissions(Permission.SUPPORT_MANAGE)
  supportDetail(@Param('id') id: string) {
    return this.service.supportDetail(id);
  }
  @Post('support')
  @Permissions(Permission.SUPPORT_MANAGE)
  @SecurityRateLimit({
    identifiers: ['user'],
    key: 'support-create',
    limit: 20,
    ttlSeconds: 300,
  })
  createSupport(
    @Body() dto: CreateSupportDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.createSupport(dto, user.id);
  }
  @Patch('support/:id') @Permissions(Permission.SUPPORT_MANAGE) updateSupport(
    @Param('id') id: string,
    @Body() dto: UpdateSupportDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.updateSupport(id, dto, user.id);
  }
  @Get('notifications') notifications(
    @Query() query: ExpansionQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.notifications(user.id, query);
  }
  @Post('notifications/read-all') readAll(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.markAllNotificationsRead(user.id);
  }
  @Post('notifications/:id/read') read(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.markRead(user.id, id);
  }
}
