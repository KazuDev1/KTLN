import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AiCreditService } from './ai-credit.service';

@ApiBearerAuth()
@ApiTags('AI Credit')
@Roles(P2pRole.BORROWER)
@Controller({ path: 'borrower/credit', version: '1' })
export class AiCreditController {
  constructor(private readonly service: AiCreditService) {}

  @Get('score')
  score(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getBorrowerScore(user.id);
  }
}
