import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { CreditScoreService } from './credit-score.service';
@ApiBearerAuth()
@ApiTags('Credit Score')
@Roles(P2pRole.BORROWER)
@Controller({ path: 'borrower', version: '1' })
export class CreditScoreController {
  constructor(private readonly service: CreditScoreService) {}
  @Get('credit-score') getCreditScore(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getCreditSummary(user.id, { checkSetup: true });
  }
  @Get('credit-score/history')
  getCreditScoreHistory(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getHistory(user.id);
  }
}
