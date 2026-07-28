import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import { InMemoryUserRepository } from '@modules/users/repositories/in-memory-user.repository';
import { KeycloakAccessTokenService } from '@integrations/keycloak-access-token.service';
import { P2pAuthService } from '@modules/p2p-auth/p2p-auth.service';
import { AuthService } from './auth.service';

class TestPasswordHasher implements PasswordHasher {
  compare(plainText: string, passwordHash: string): Promise<boolean> {
    return Promise.resolve(passwordHash === `hashed:${plainText}`);
  }

  hash(plainText: string): Promise<string> {
    return Promise.resolve(`hashed:${plainText}`);
  }
}

describe('AuthService', () => {
  let authService: AuthService;
  let passwordHasher: TestPasswordHasher;
  let userRepository: InMemoryUserRepository;

  beforeEach(() => {
    passwordHasher = new TestPasswordHasher();
    userRepository = new InMemoryUserRepository();
    authService = new AuthService(
      new JwtService({ secret: 'test-secret' }),
      { get: jest.fn(() => 'development') } as unknown as ConfigService,
      {} as KeycloakAccessTokenService,
      {} as P2pAuthService,
      passwordHasher,
      userRepository,
    );
  });

  async function createUser(overrides = {}) {
    return userRepository.create({
      email: 'user@example.com',
      name: 'Test User',
      passwordHash: await passwordHasher.hash('Password123!'),
      permissions: [Permission.USER_READ],
      roles: [Role.EMPLOYEE, Role.HR],
      ...overrides,
    });
  }

  it('logs in successfully', async () => {
    await createUser();

    const result = await authService.login({
      email: 'user@example.com',
      password: 'Password123!',
    });

    expect(result.accessToken).toEqual(expect.any(String));
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(result.user.email).toBe('user@example.com');
  });

  it('rejects wrong password', async () => {
    await createUser();

    await expect(
      authService.login({
        email: 'user@example.com',
        password: 'WrongPassword123!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects locked user', async () => {
    await createUser({ status: 'LOCKED' });

    await expect(
      authService.login({
        email: 'user@example.com',
        password: 'Password123!',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects inactive user', async () => {
    await createUser({ status: 'INACTIVE' });

    await expect(
      authService.login({
        email: 'user@example.com',
        password: 'Password123!',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refreshes with valid refresh token', async () => {
    await createUser();
    const loginResult = await authService.login({
      email: 'user@example.com',
      password: 'Password123!',
    });

    const refreshResult = await authService.refresh(loginResult.refreshToken);

    expect(refreshResult.accessToken).toEqual(expect.any(String));
    expect(refreshResult.refreshToken).not.toBe(loginResult.refreshToken);
  });

  it('rejects a refresh token that was already rotated', async () => {
    await createUser();
    const loginResult = await authService.login({
      email: 'user@example.com',
      password: 'Password123!',
    });

    await authService.refresh(loginResult.refreshToken);

    await expect(
      authService.refresh(loginResult.refreshToken),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects expired stored refresh token', async () => {
    await createUser();
    const loginResult = await authService.login({
      email: 'user@example.com',
      password: 'Password123!',
    });
    const user = await userRepository.findByEmail('user@example.com');

    if (!user) {
      throw new Error('Expected user to exist');
    }

    user.refreshTokens.forEach((token) => {
      token.expiresAt = new Date(Date.now() - 1000);
    });

    await expect(
      authService.refresh(loginResult.refreshToken),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects invalid refresh token', async () => {
    await createUser();

    await expect(
      authService.refresh('invalid-refresh-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('supports user with multiple roles', async () => {
    await createUser();

    const result = await authService.login({
      email: 'user@example.com',
      password: 'Password123!',
    });

    expect(result.user.roles).toEqual([Role.EMPLOYEE, Role.HR]);
  });

  it('does not return password in auth response', async () => {
    await createUser();

    const result = await authService.login({
      email: 'user@example.com',
      password: 'Password123!',
    });

    expect(result.user).not.toHaveProperty('password');
    expect(result.user).not.toHaveProperty('passwordHash');
  });
});
