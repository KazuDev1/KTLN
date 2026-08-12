import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { AppException } from '@common/exceptions/app.exception';
import { Reflector } from '@nestjs/core';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { PERMISSIONS_KEY } from '@common/decorators/permissions.decorator';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';
import { ROLES_KEY } from '@common/decorators/roles.decorator';
import { AuthService } from '@modules/auth/auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { PermissionsGuard } from './permissions.guard';
import { RolesGuard } from './roles.guard';

function createContext(user?: {
  permissions: Permission[];
  roles: Role[];
}): ExecutionContext {
  return {
    getClass: () => class TestController {},
    getHandler: () => function testHandler() {},
    switchToHttp: () => ({
      getRequest: () => ({
        headers: {},
        user,
      }),
    }),
  } as unknown as ExecutionContext;
}

describe('Authentication and authorization guards', () => {
  it('allows public API without JWT', async () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) => key === IS_PUBLIC_KEY),
    } as unknown as Reflector;
    const authService = {} as AuthService;
    const guard = new JwtAuthGuard(authService, reflector);

    await expect(guard.canActivate(createContext())).resolves.toBe(true);
  });

  it('rejects API requiring role when user lacks role', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === ROLES_KEY ? [Role.ADMIN] : false,
      ),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(() =>
      guard.canActivate(
        createContext({
          permissions: [],
          roles: [Role.EMPLOYEE],
        }),
      ),
    ).toThrow(AppException);
  });

  it('rejects API requiring permission when user lacks permission', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === PERMISSIONS_KEY ? [Permission.USER_MANAGE] : false,
      ),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(() =>
      guard.canActivate(
        createContext({
          permissions: [Permission.USER_READ],
          roles: [Role.ADMIN],
        }),
      ),
    ).toThrow(AppException);
  });
});
