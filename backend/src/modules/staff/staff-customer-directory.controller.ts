import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@common/constants/role.constant';
import { Permission } from '@common/constants/permission.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { StaffCustomerDirectoryQueryDto } from './dto/staff-customer-directory.dto';
import { StaffCustomerDirectoryService } from './staff-customer-directory.service';

@ApiBearerAuth()
@ApiTags('Staff Customer Directory')
@StaffOnly()
@Permissions(Permission.USER_READ)
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Controller({ path: 'staff', version: '1' })
export class StaffCustomerDirectoryController {
  constructor(private readonly directory: StaffCustomerDirectoryService) {}

  @Get('borrowers')
  listBorrowers(@Query() query: StaffCustomerDirectoryQueryDto) {
    return this.directory.listBorrowers(query);
  }

  @Get('borrowers/:id')
  getBorrower(@Param('id') userId: string) {
    return this.directory.getBorrower(userId);
  }

  @Get('borrowers/:id/blockchain-events')
  getBorrowerBlockchainEvents(
    @Param('id') userId: string,
    @Query('pageSize') pageSize?: string,
    @Query('bookmark') bookmark?: string,
    @Query('eventType') eventType?: string,
    @Query('paginated') paginated?: string,
  ) {
    return this.directory.getBorrowerBlockchainEvents(userId, {
      pageSize,
      bookmark,
      eventType,
      paginated,
    });
  }

  @Get('investors')
  listInvestors(@Query() query: StaffCustomerDirectoryQueryDto) {
    return this.directory.listInvestors(query);
  }

  @Get('investors/:id')
  getInvestor(@Param('id') userId: string) {
    return this.directory.getInvestor(userId);
  }

  @Get('investors/:id/blockchain-events')
  getInvestorBlockchainEvents(
    @Param('id') userId: string,
    @Query('pageSize') pageSize?: string,
    @Query('bookmark') bookmark?: string,
    @Query('eventType') eventType?: string,
    @Query('paginated') paginated?: string,
  ) {
    return this.directory.getInvestorBlockchainEvents(userId, {
      pageSize,
      bookmark,
      eventType,
      paginated,
    });
  }
}
