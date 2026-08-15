import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@common/constants/role.constant';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { StaffCustomerDirectoryQueryDto } from './dto/staff-customer-directory.dto';
import { StaffCustomerDirectoryService } from './staff-customer-directory.service';

@ApiBearerAuth()
@ApiTags('Staff Customer Directory')
@StaffOnly()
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

  @Get('investors')
  listInvestors(@Query() query: StaffCustomerDirectoryQueryDto) {
    return this.directory.listInvestors(query);
  }

  @Get('investors/:id')
  getInvestor(@Param('id') userId: string) {
    return this.directory.getInvestor(userId);
  }
}
