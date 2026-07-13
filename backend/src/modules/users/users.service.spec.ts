import { ConflictException } from '@nestjs/common';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { InMemoryUserRepository } from './repositories/in-memory-user.repository';
import { UsersService } from './users.service';

class TestPasswordHasher implements PasswordHasher {
  compare(plainText: string, passwordHash: string): Promise<boolean> {
    return Promise.resolve(passwordHash === `hashed:${plainText}`);
  }

  hash(plainText: string): Promise<string> {
    return Promise.resolve(`hashed:${plainText}`);
  }
}

describe('UsersService', () => {
  function createService(): UsersService {
    return new UsersService(
      new TestPasswordHasher(),
      new InMemoryUserRepository(),
    );
  }

  it('does not return password in user response', async () => {
    const service = createService();

    const user = await service.createUser({
      email: 'safe@example.com',
      name: 'Safe User',
      password: 'Password123!',
      permissions: [Permission.USER_READ],
      roles: [Role.EMPLOYEE],
    });

    expect(user).not.toHaveProperty('password');
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('prevents duplicate normalized email', async () => {
    const service = createService();

    await service.createUser({
      email: 'duplicate@example.com',
      name: 'First User',
      password: 'Password123!',
      roles: [Role.EMPLOYEE],
    });

    await expect(
      service.createUser({
        email: 'DUPLICATE@example.com',
        name: 'Second User',
        password: 'Password123!',
        roles: [Role.EMPLOYEE],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
