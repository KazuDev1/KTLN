import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

@Injectable()
export class AiCreditService {
  constructor(
    @InjectModel(BorrowerProfile.name)
    private readonly profiles: Model<BorrowerProfile>,
  ) {}

  async getBorrowerScore(userId: string) {
    const profile = await this.profiles
      .findOne({ userId })
      .select('creditScore creditScoreUpdatedAt -_id')
      .lean()
      .exec();
    if (!profile) {
      throw new AppException(ErrorCode.BORROWER_PROFILE_NOT_FOUND);
    }
    return profile;
  }
}
