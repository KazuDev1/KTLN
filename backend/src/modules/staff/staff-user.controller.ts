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
import { Role } from '@common/constants/role.constant';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import {
  CreateStaffUserDto,
  StaffListQueryDto,
  UpdateStaffRoleDto,
  UpdateStaffStatusDto,
} from './dto/staff-management.dto';
import { StaffUserService } from './staff-user.service';

@ApiBearerAuth()
@ApiTags('Staff Management')
@StaffOnly()
@Roles(Role.ADMIN)
@Controller({ path: 'staff/users', version: '1' })
export class StaffUserController {
  constructor(private readonly staffUsers: StaffUserService) {}

  @Get()
  list(@Query() query: StaffListQueryDto) {
    return this.staffUsers.list(query);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateStaffUserDto,
  ) {
    return this.staffUsers.create(input, user.id);
  }

  @Patch(':id/role')
  updateRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') staffUserId: string,
    @Body() input: UpdateStaffRoleDto,
  ) {
    return this.staffUsers.updateRole(staffUserId, input.role, user.id);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') staffUserId: string,
    @Body() input: UpdateStaffStatusDto,
  ) {
    return this.staffUsers.updateStatus(staffUserId, input.status, user.id);
  }
}
