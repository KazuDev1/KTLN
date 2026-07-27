import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRE_APPROVED_EKYC_KEY } from '@common/decorators/require-approved-ekyc.decorator';
import { PrismaService } from '@infra/database/prisma.service';
import { RequestWithUser } from '@common/interfaces/request-with-user.interface';

@Injectable()
export class ApprovedEkycGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<boolean>(REQUIRE_APPROVED_EKYC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) return true;

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (!request.user) {
      throw new UnauthorizedException({ error: 'AUTH_TOKEN_INVALID', message: 'Bearer token is required' });
    }
    const user = await this.prisma.p2pUser.findUnique({
      select: { ekycStatus: true },
      where: { id: request.user.id },
    });
    if (user?.ekycStatus === 'APPROVED') return true;

    throw new ForbiddenException({
      error: 'EKYC_NOT_APPROVED',
      message: 'Complete eKYC before using financial features',
    });
  }
}
