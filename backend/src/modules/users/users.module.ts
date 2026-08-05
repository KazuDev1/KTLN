import { Module } from '@nestjs/common';
import { DatabaseModule } from '@infra/database/database.module';
import { PASSWORD_HASHER } from '@common/utils/password-hasher.interface';
import { Pbkdf2PasswordHasher } from '@common/utils/pbkdf2-password-hasher.service';
import { MongodbUserRepository } from './repositories/mongodb-user.repository';
import { USER_REPOSITORY } from './repositories/user.repository.interface';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { P2pAuthModule } from '@modules/p2p-auth/p2p-auth.module';

@Module({
  controllers: [UsersController],
  exports: [PASSWORD_HASHER, USER_REPOSITORY, UsersService],
  imports: [DatabaseModule, P2pAuthModule],
  providers: [
    UsersService,
    Pbkdf2PasswordHasher,
    {
      provide: PASSWORD_HASHER,
      useExisting: Pbkdf2PasswordHasher,
    },
    {
      provide: USER_REPOSITORY,
      useClass: MongodbUserRepository,
    },
  ],
})
export class UsersModule {}
