import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { P2pRole } from '@common/constants/role.constant';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { ContractService } from './contract.service';

@ApiBearerAuth()
@ApiTags('Contracts')
@Controller({ path: 'borrower/contracts', version: '1' })
export class BorrowerContractsController {
  constructor(private readonly service: ContractService) {}

  @Get()
  @Roles(P2pRole.BORROWER)
  @ApiOperation({ summary: 'List all contracts belonging to the borrower' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listForUser(user.id);
  }
}
