import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { BorrowerService } from './borrower.service';
import { UpdateBorrowerProfileDto } from './dto/update-borrower-profile.dto';

@ApiBearerAuth()
@ApiTags('Borrower')
@Roles(P2pRole.BORROWER)
@Controller({ path: 'borrower', version: '1' })
export class BorrowerController {
  constructor(private readonly service: BorrowerService) {}

  @Get('profile')
  profile(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getProfile(user.id);
  }

  @Patch('profile')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: UpdateBorrowerProfileDto,
  ) {
    return this.service.updateProfile(user.id, input);
  }

}
