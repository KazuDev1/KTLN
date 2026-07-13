import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Public } from '@common/decorators/public.decorator';
import { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AuthService } from './auth.service';
import { AuthTokenResponseDto } from './dto/auth-token-response.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';

@ApiTags('Auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @ApiOkResponse({ type: AuthTokenResponseDto })
  login(@Body() input: LoginDto): Promise<AuthTokenResponseDto> {
    return this.authService.login(input);
  }

  @Public()
  @Post('refresh')
  @ApiOkResponse({ type: AuthTokenResponseDto })
  refresh(@Body() input: RefreshTokenDto): Promise<AuthTokenResponseDto> {
    return this.authService.refresh(input.refreshToken);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOkResponse({ description: 'Returns current authenticated user payload.' })
  me(@CurrentUser() user: AuthenticatedUser | undefined) {
    return user;
  }
}
