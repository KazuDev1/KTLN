import { AgreementSigningService } from './agreement-signing.service';
import { Controller, Post, Get, Param, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { ContractService } from './contract.service';
import { ContractStaffQueryDto } from './dto/contract-staff-query.dto';

@ApiBearerAuth()
@ApiTags('Staff Contracts')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Permissions(Permission.FINANCIAL_DATA_READ)
@Controller({ path: 'staff/contracts', version: '1' })
export class ContractStaffController {
  constructor(
    private readonly service: ContractService,
    private signing: AgreementSigningService,
  ) {}
  @Get('signing/:loanId')
  signingStatus(@Param('loanId') id: string) {
    return this.signing.view(id);
  }
  @Post('signing/:loanId/remind')
  remind(@Param('loanId') id: string) {
    return this.signing.remind(id);
  }

  @Get()
  @ApiOperation({
    summary: 'Contract oversight list with SmartCA signing status summary',
  })
  list(@Query() query: ContractStaffQueryDto) {
    return this.service.listForStaff(query);
  }

  @Get(':id/content')
  @ApiOperation({ summary: 'Open the signed PDF for an exact contract record' })
  async content(@Param('id') id: string, @Res() res: Response) {
    const body = await this.service.readSignedContractForStaff(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(Buffer.from(body));
  }
}
