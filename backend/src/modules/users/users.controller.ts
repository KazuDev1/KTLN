import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { UsersService } from './users.service';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { P2pAuthService } from '@modules/p2p-auth/p2p-auth.service';

@ApiBearerAuth()
@ApiTags('Users')
@Controller({ path: 'users', version: '1' })
@Roles(Role.ADMIN, Role.SUPER_ADMIN, Role.HR)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly p2pAuthService: P2pAuthService,
  ) {}

  @Get('me')
  @Roles()
  @ApiOkResponse({ description: 'Returns the current P2P user profile.' })
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.p2pAuthService.me(user.id);
  }

  @Post()
  @Permissions(Permission.USER_CREATE)
  @ApiCreatedResponse({ type: UserResponseDto })
  createUser(@Body() input: CreateUserDto): Promise<UserResponseDto> {
    return this.usersService.createUser(input);
  }

  @Get()
  @Permissions(Permission.USER_READ)
  @ApiOkResponse({ type: UserResponseDto, isArray: true })
  findAllUsers(): Promise<UserResponseDto[]> {
    return this.usersService.findAllUsers();
  }

  @Get(':id')
  @Permissions(Permission.USER_READ)
  @ApiOkResponse({ type: UserResponseDto })
  findUserById(@Param('id') userId: string): Promise<UserResponseDto> {
    return this.usersService.findUserById(userId);
  }

  @Patch(':id')
  @Permissions(Permission.USER_UPDATE)
  @ApiOkResponse({ type: UserResponseDto })
  updateUser(
    @Param('id') userId: string,
    @Body() input: UpdateUserDto,
  ): Promise<UserResponseDto> {
    return this.usersService.updateUser(userId, input);
  }
}
