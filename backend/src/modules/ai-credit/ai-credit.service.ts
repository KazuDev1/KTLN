import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';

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
      throw new NotFoundException({
        error: 'BORROWER_PROFILE_NOT_FOUND',
        message: 'Borrower profile was not found',
      });
    }
    return profile;
  }
}
