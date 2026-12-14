import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@common/constants/role.constant';
import { Permission } from '@common/constants/permission.constant';
import { reviewPermissions } from '@common/security/review-permissions';
import { Permissions } from '@common/decorators/permissions.decorator';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { EkycDecisionDto } from './dto/ekyc.dto';
import { EkycService } from './ekyc.service';

@ApiBearerAuth()
@ApiTags('Admin eKYC')
@StaffOnly()
@Permissions(Permission.USER_READ)
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Controller({ path: 'admin/ekyc', version: '1' })
export class EkycAdminController {
  constructor(private readonly ekycService: EkycService) {}

  @Get('reviews')
  list(
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
  ) {
    return this.ekycService.adminList(status, page, limit, search);
  }

  @Get('users/:userId/review')
  async resolveUserReview(@Param('userId') userId: string) {
    const detail = await this.ekycService.adminDetailForUser(userId);
    return { profileId: detail?.id ?? null };
  }

  @Get('reviews/:id')
  detail(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.ekycService.adminDetail(id, user);
  }

  @Post('reviews/:id/claim')
  @Permissions(...reviewPermissions.decideEkyc)
  claim(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.ekycService.startReview(id, user);
  }

  @Post('reviews/:id/citizen-id')
  @Permissions(...reviewPermissions.revealCitizenId)
  revealCitizenId(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ekycService.revealCitizenId(id, user);
  }

  @Post('reviews/:id/decision')
  @Permissions(...reviewPermissions.decideEkyc)
  decision(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: EkycDecisionDto,
  ) {
    return this.ekycService.decide(id, user, input);
  }
}
