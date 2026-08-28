import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@common/constants/role.constant';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { ContractService } from './contract.service';
import { ContractStaffQueryDto } from './dto/contract-staff-query.dto';

@ApiBearerAuth()
@ApiTags('Staff Contracts')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Controller({ path: 'staff/contracts', version: '1' })
export class ContractStaffController {
  constructor(private readonly service: ContractService) {}

  @Get()
  @ApiOperation({
    summary: 'Contract oversight list with SmartCA signing status summary',
  })
  list(@Query() query: ContractStaffQueryDto) {
    return this.service.listForStaff(query);
  }
}
