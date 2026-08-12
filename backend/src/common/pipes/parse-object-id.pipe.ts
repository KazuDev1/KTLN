import { Injectable, PipeTransform } from '@nestjs/common';
import { Types } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

@Injectable()
export class ParseObjectIdPipe implements PipeTransform<
  string,
  Types.ObjectId
> {
  transform(value: string): Types.ObjectId {
    if (!Types.ObjectId.isValid(value)) {
      throw new AppException(ErrorCode.INVALID_OBJECT_ID);
    }
    return new Types.ObjectId(value);
  }
}
