import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { REQUIRE_APPROVED_EKYC_KEY } from '@common/decorators/require-approved-ekyc.decorator';
import { RequestWithUser } from '@common/interfaces/request-with-user.interface';
import { User } from '@modules/users/schemas/user.schema';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

@Injectable()
export class ApprovedEkycGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_APPROVED_EKYC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required) return true;

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (!request.user) {
      throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    }
    const user = await this.users
      .findOne({ id: request.user.id })
      .select('ekycStatus -_id')
      .lean()
      .exec();
    if (user?.ekycStatus === 'APPROVED') return true;

    throw new AppException(ErrorCode.EKYC_NOT_APPROVED);
  }
}
