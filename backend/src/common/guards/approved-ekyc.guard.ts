import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { REQUIRE_APPROVED_EKYC_KEY } from '@common/decorators/require-approved-ekyc.decorator';
import { RequestWithUser } from '@common/interfaces/request-with-user.interface';
import { P2pUser } from '@infra/database/schemas/database.schemas';

@Injectable()
export class ApprovedEkycGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectModel(P2pUser.name) private readonly users: Model<P2pUser>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_APPROVED_EKYC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required) return true;

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (!request.user) {
      throw new UnauthorizedException({
        error: 'AUTH_TOKEN_INVALID',
        message: 'Bearer token is required',
      });
    }
    const user = await this.users
      .findOne({ id: request.user.id })
      .select('ekycStatus -_id')
      .lean()
      .exec();
    if (user?.ekycStatus === 'APPROVED') return true;

    throw new ForbiddenException({
      error: 'EKYC_NOT_APPROVED',
      message: 'Complete eKYC before using financial features',
    });
  }
}
