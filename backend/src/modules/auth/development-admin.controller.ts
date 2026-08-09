import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '@common/decorators/public.decorator';
import { AuthService } from './auth.service';
import { DevelopmentAdminLoginDto } from './dto/development-admin-login.dto';

@ApiTags('Development Admin Auth')
@Controller({ path: 'admin/auth', version: '1' })
export class DevelopmentAdminController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  login(@Body() input: DevelopmentAdminLoginDto) {
    return this.authService.loginDevelopmentAdmin(
      input.username,
      input.password,
    );
  }
}
