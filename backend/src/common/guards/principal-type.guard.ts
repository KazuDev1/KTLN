import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode } from '@common/constants/error-code.constant';
import { APP_USER_ONLY_KEY } from '@common/decorators/app-user-only.decorator';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';
import { STAFF_ONLY_KEY } from '@common/decorators/staff-only.decorator';
import { AppException } from '@common/exceptions/app.exception';
import { RequestWithUser } from '@common/interfaces/request-with-user.interface';

@Injectable()
export class PrincipalTypeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }

    const requiresStaff = this.reflector.getAllAndOverride<boolean>(
      STAFF_ONLY_KEY,
      targets,
    );
    const requiresAppUser = this.reflector.getAllAndOverride<boolean>(
      APP_USER_ONLY_KEY,
      targets,
    );
    if (!requiresStaff && !requiresAppUser) return true;

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const actorType = request.user?.actorType;
    if (
      (requiresStaff && actorType !== 'STAFF') ||
      (requiresAppUser && actorType !== 'APP_USER')
    ) {
      throw new AppException(ErrorCode.AUTHORIZATION_FORBIDDEN);
    }
    return true;
  }
}
