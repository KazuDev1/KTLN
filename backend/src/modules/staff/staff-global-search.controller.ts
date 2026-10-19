import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { StaffGlobalSearchDto } from './dto/staff-global-search.dto';
import { StaffGlobalSearchService } from './staff-global-search.service';

@ApiBearerAuth()
@ApiTags('Staff Global Search')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Permissions(Permission.USER_READ, Permission.FINANCIAL_DATA_READ)
@Controller({ path: 'staff/search', version: '1' })
export class StaffGlobalSearchController {
  constructor(private readonly searchService: StaffGlobalSearchService) {}

  @Get()
  search(@Query() query: StaffGlobalSearchDto) {
    return this.searchService.search(query);
  }
}
