import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { Types } from 'mongoose';

@Injectable()
export class ParseObjectIdPipe implements PipeTransform<
  string,
  Types.ObjectId
> {
  transform(value: string): Types.ObjectId {
    if (!Types.ObjectId.isValid(value)) {
      throw new BadRequestException({
        error: 'INVALID_OBJECT_ID',
        message: 'MongoDB ObjectId is invalid',
      });
    }
    return new Types.ObjectId(value);
  }
}
