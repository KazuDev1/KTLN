import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { ContractService } from './contract.service';

@ApiBearerAuth()
@ApiTags('Contracts')
@Controller({ path: 'contracts', version: '1' })
export class ContractController {
  constructor(private readonly service: ContractService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listForUser(user.id);
  }
}
