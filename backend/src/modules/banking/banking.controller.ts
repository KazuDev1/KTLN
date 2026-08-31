import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { BankingService } from './banking.service';
import { LinkBankAccountDto } from './dto/link-bank-account.dto';

@ApiBearerAuth()
@ApiTags('Banking')
@Controller({ path: 'banking', version: '1' })
export class BankingController {
  constructor(private readonly service: BankingService) {}

  @Get('banks') banks() {
    return this.service.listBanks();
  }

  @Post('accounts/link') link(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: LinkBankAccountDto,
  ) {
    return this.service.link(user.id, input.bankCode);
  }

  @Get('accounts') accounts(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listAccounts(user.id);
  }
}
