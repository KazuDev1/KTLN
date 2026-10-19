import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { StaffAuthorizationService } from '@modules/auth/staff-authorization.service';
import { UpdateStaffPermissionsDto } from './dto/update-staff-permissions.dto';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { StaffRolesService } from './staff-roles.service';

@ApiBearerAuth()
@ApiTags('Staff Roles')
@StaffOnly()
@Roles(Role.ADMIN)
@Permissions(Permission.USER_MANAGE)
@Controller({ path: 'staff/roles', version: '1' })
export class StaffRolesController {
  constructor(
    private readonly service: StaffRolesService,
    private readonly authorization: StaffAuthorizationService,
  ) {}

  @Put(':role/permissions')
  update(
    @Param('role') role: string,
    @Body() body: UpdateStaffPermissionsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.authorization.update(
      role,
      body.permissions,
      body.revision,
      actor,
    );
  }

  @Get()
  @ApiOperation({
    summary: 'Role catalog with permission matrix and per-role staff counts',
  })
  list() {
    return this.service.getRoleCatalog();
  }
}
