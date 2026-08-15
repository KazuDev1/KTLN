import { ExecutionContext } from '@nestjs/common';
import { AppException } from '@common/exceptions/app.exception';
import { Reflector } from '@nestjs/core';
import { APP_USER_ONLY_KEY } from '@common/decorators/app-user-only.decorator';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { PERMISSIONS_KEY } from '@common/decorators/permissions.decorator';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';
import { ROLES_KEY } from '@common/decorators/roles.decorator';
import { STAFF_ONLY_KEY } from '@common/decorators/staff-only.decorator';
import { AuthService } from '@modules/auth/auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { PermissionsGuard } from './permissions.guard';
import { PrincipalTypeGuard } from './principal-type.guard';
import { RolesGuard } from './roles.guard';

function createContext(user?: {
  actorType?: 'APP_USER' | 'STAFF';
  permissions: string[];
  roles: string[];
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

  it.each(['BORROWER', 'INVESTOR'])(
    'blocks an app %s principal from staff-only APIs',
    (role) => {
      const reflector = {
        getAllAndOverride: jest.fn((key: string) => key === STAFF_ONLY_KEY),
      } as unknown as Reflector;
      const guard = new PrincipalTypeGuard(reflector);

      expect(() =>
        guard.canActivate(
          createContext({
            actorType: 'APP_USER',
            permissions: [],
            roles: [role],
          }),
        ),
      ).toThrow(AppException);
    },
  );

  it('allows an employee staff principal through a staff-only guard', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) => key === STAFF_ONLY_KEY),
    } as unknown as Reflector;
    const guard = new PrincipalTypeGuard(reflector);

    expect(
      guard.canActivate(
        createContext({
          actorType: 'STAFF',
          permissions: [Permission.USER_READ],
          roles: [Role.EMPLOYEE],
        }),
      ),
    ).toBe(true);
  });

  it('blocks an employee from the ADMIN-only staff management API', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === ROLES_KEY ? [Role.ADMIN] : false,
      ),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(() =>
      guard.canActivate(
        createContext({
          actorType: 'STAFF',
          permissions: [Permission.USER_READ],
          roles: [Role.EMPLOYEE],
        }),
      ),
    ).toThrow(AppException);
  });

  it('allows an ADMIN staff principal to manage staff', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === ROLES_KEY ? [Role.ADMIN] : false,
      ),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(
      guard.canActivate(
        createContext({
          actorType: 'STAFF',
          permissions: [Permission.USER_MANAGE],
          roles: [Role.ADMIN],
        }),
      ),
    ).toBe(true);
  });

  it('blocks a staff principal from app-user-only APIs', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) => key === APP_USER_ONLY_KEY),
    } as unknown as Reflector;
    const guard = new PrincipalTypeGuard(reflector);

    expect(() =>
      guard.canActivate(
        createContext({
          actorType: 'STAFF',
          permissions: [],
          roles: [Role.ADMIN],
        }),
      ),
    ).toThrow(AppException);
  });
});
