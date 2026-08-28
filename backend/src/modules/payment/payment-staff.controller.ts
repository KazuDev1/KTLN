import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@common/constants/role.constant';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { PaymentService } from './payment.service';
import { PaymentStaffQueryDto } from './dto/payment-staff-query.dto';

@ApiBearerAuth()
@ApiTags('Staff Payments')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Controller({ path: 'staff/payments', version: '1' })
export class PaymentStaffController {
  constructor(private readonly service: PaymentService) {}

  @Get()
  @ApiOperation({
    summary: 'Platform-wide payment and repayment oversight list',
  })
  list(@Query() query: PaymentStaffQueryDto) {
    return this.service.listForStaff(query);
  }
}
