import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  ServiceUnavailableException,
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
  DocumentDraftDto,
  EditDocumentDraftDto,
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
    return this.service.history('support', id, query);
  }
  @Get('documents/:id/history')
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  documentHistory(@Param('id') id: string, @Query() query: ExpansionQueryDto) {
    return this.service.history('documents', id, query);
  }
  @Get('products/:kind/:id') product(
    @Param('kind') kind: string,
    @Param('id') id: string,
  ) {
    return this.service.product(kind, id);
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
  @Get('documents')
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  documents(@Query() query: ExpansionQueryDto) {
    return this.service.documentCatalog(query);
  }
  @Post('documents')
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  createDocument(
    @Body() dto: DocumentDraftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.createDocument(dto, user.id);
  }
  @Patch('documents/:id')
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  editDocument(
    @Param('id') id: string,
    @Body() dto: EditDocumentDraftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.editDocument(id, dto, user.id);
  }
  @Post('documents/:id/publish')
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  publishDocument() {
    throw new ServiceUnavailableException(
      'DOCUMENT_POLICY_CONSUMER_UNAVAILABLE',
    );
  }
  @Get('sync-drift')
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  @SecurityRateLimit({
    identifiers: ['user'],
    key: 'sync-drift-read',
    limit: 6,
    ttlSeconds: 60,
  })
  drift(@Query() query: ExpansionQueryDto) {
    return this.service.drift(query);
  }
  @Get('notifications') notifications(
    @Query() query: ExpansionQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.notifications(user.id, query);
  }
  @Post('notifications/:id/read') read(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.markRead(user.id, id);
  }
  @Get('blockchain') blockchain(@Query() query: ExpansionQueryDto) {
    return this.service.blockchain(query);
  }
}
