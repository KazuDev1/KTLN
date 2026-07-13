import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ErrorCode } from '@common/constants/error-code.constant';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { toUserResponse } from './mappers/user-response.mapper';
import { USER_REPOSITORY } from './repositories/user.repository.interface';
import type { UserRepository } from './repositories/user.repository.interface';

@Injectable()
export class UsersService {
  constructor(
    @Inject(PASSWORD_HASHER)
    private readonly passwordHasher: PasswordHasher,
    @Inject(USER_REPOSITORY)
    private readonly userRepository: UserRepository,
  ) {}

  async createUser(input: CreateUserDto): Promise<UserResponseDto> {
    const existingUser = await this.userRepository.findByEmail(input.email);

    if (existingUser) {
      throw new ConflictException({
        error: ErrorCode.USER_EMAIL_ALREADY_EXISTS,
        message: 'Email already exists',
      });
    }

    const user = await this.userRepository.create({
      email: input.email,
      name: input.name,
      passwordHash: await this.passwordHasher.hash(input.password),
      permissions: input.permissions,
      roles: input.roles,
    });

    return toUserResponse(user);
  }

  async findAllUsers(): Promise<UserResponseDto[]> {
    const users = await this.userRepository.findAll();

    return users.map(toUserResponse);
  }

  async findUserById(userId: string): Promise<UserResponseDto> {
    const user = await this.userRepository.findById(userId);

    if (!user) {
      throw new NotFoundException({
        error: ErrorCode.USER_NOT_FOUND,
        message: 'User not found',
      });
    }

    return toUserResponse(user);
  }

  async updateUser(
    userId: string,
    input: UpdateUserDto,
  ): Promise<UserResponseDto> {
    const user = await this.userRepository.update(userId, input);

    if (!user) {
      throw new NotFoundException({
        error: ErrorCode.USER_NOT_FOUND,
        message: 'User not found',
      });
    }

    return toUserResponse(user);
  }
}
