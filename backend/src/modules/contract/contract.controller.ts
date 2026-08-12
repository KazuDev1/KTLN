import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { ContractService } from './contract.service';

@ApiBearerAuth()
@ApiTags('Contracts')
@Controller({ path: 'borrower/loans', version: '1' })
export class ContractController {
  constructor(private readonly service: ContractService) {}

  @Get('contracts')
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listForUser(user.id);
  }

  @Post(':loanId/contract')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    return this.service.createForLoan(user.id, loanId);
  }

  @Get(':loanId/contract')
  getByLoan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    return this.service.getByLoan(user.id, loanId);
  }

  @Post(':loanId/contract/sign')
  sign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Body('smartOtp') smartOtp: string,
  ) {
    return this.service.signContract(user.id, loanId, smartOtp);
  }
}
