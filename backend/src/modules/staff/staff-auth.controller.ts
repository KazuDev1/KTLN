import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Public } from '@common/decorators/public.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { RefreshTokenDto } from '@modules/auth/dto/refresh-token.dto';
import { StaffLoginDto } from './dto/staff-auth.dto';
import { StaffAuthService } from './staff-auth.service';

@ApiTags('Staff Auth')
@Controller({ path: 'staff/auth', version: '1' })
export class StaffAuthController {
  constructor(private readonly staffAuth: StaffAuthService) {}

  @Public()
  @Post('login')
  login(@Body() input: StaffLoginDto) {
    return this.staffAuth.login(input.email, input.password);
  }

  @Public()
  @Post('refresh')
  refresh(@Body() input: RefreshTokenDto) {
    return this.staffAuth.refresh(input.refreshToken);
  }

  @Public()
  @Post('logout')
  logout(@Body() input: RefreshTokenDto) {
    return this.staffAuth.logout(input.refreshToken);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOkResponse({ description: 'Returns the current internal staff user.' })
  @StaffOnly()
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.staffAuth.me(user.id);
  }
}
