import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import { Pbkdf2PasswordHasher } from '@common/utils/pbkdf2-password-hasher.service';
import { PrismaUserRepository } from './repositories/prisma-user.repository';
import { USER_REPOSITORY } from './repositories/user.repository.interface';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [UsersController],
  exports: [PASSWORD_HASHER, USER_REPOSITORY, UsersService],
  imports: [DatabaseModule],
  providers: [
    UsersService,
    Pbkdf2PasswordHasher,
    {
      provide: PASSWORD_HASHER,
      useExisting: Pbkdf2PasswordHasher,
    },
    {
      provide: USER_REPOSITORY,
      useClass: PrismaUserRepository,
    },
  ],
})
export class UsersModule {}
