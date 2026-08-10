import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';
import { AuthService } from '@modules/auth/auth.service';
import { RequestWithUser } from '@common/interfaces/request-with-user.interface';
import { ErrorCode } from '@common/constants/error-code.constant';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly authService: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = this.extractBearerToken(request.headers.authorization);

    if (!token) {
      throw new UnauthorizedException({
        error: ErrorCode.AUTH_TOKEN_INVALID,
        message: 'Bearer token is required',
      });
    }

    const payload = await this.authService.validateAccessToken(token);

    request.user = {
      actorType: payload.actorType,
      email: payload.email,
      id: payload.sub,
      permissions: payload.permissions ?? [],
      phoneNumber: payload.phoneNumber,
      role: payload.role,
      roles: payload.roles ?? [],
      status: payload.status,
    };

    return true;
  }

  private extractBearerToken(authorization?: string): string | null {
    const [type, token] = authorization?.split(' ') ?? [];

    return type === 'Bearer' && token ? token : null;
  }
}
