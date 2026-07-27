import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { InvestorService } from './investor.service';
import { UpdateInvestorProfileDto } from './dto/update-investor-profile.dto';

@ApiBearerAuth()
@ApiTags('Investor')
@Roles(P2pRole.INVESTOR, P2pRole.LENDER)
@Controller({ path: 'investor', version: '1' })
export class InvestorController {
  constructor(private readonly service: InvestorService) {}

  @Get('profile')
  profile(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getProfile(user.id);
  }

  @Patch('profile')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: UpdateInvestorProfileDto,
  ) {
    return this.service.updateProfile(user.id, input);
  }
}
