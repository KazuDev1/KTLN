import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from '@modules/users/schemas/user.schema';
import { InvestorProfile } from './schemas/investor-profile.schema';
import { UpdateInvestorProfileDto } from './dto/update-investor-profile.dto';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

@Injectable()
export class InvestorService {
  constructor(
    @InjectModel(InvestorProfile.name)
    private readonly profiles: Model<InvestorProfile>,
    @InjectModel(User.name)
    private readonly users: Model<User>,
  ) {}

  async getProfile(userId: string) {
    const [profile, user] = await Promise.all([
      this.profiles.findOne({ userId }).exec(),
      this.users
        .findOne({ id: userId })
        .select('ekycStatus fullName phoneNumber status -_id')
        .lean()
        .exec(),
    ]);
    if (!profile) throw this.notFound();
    return { ...profile.toJSON(), user };
  }

  async updateProfile(userId: string, input: UpdateInvestorProfileDto) {
    const update: Record<string, unknown> = { ...input };
    if (input.bankAccount || input.bankName) update.bankVerifiedAt = null;
    if (input.riskTolerance) update.riskAssessmentAt = new Date();
    const profile = await this.profiles
      .findOneAndUpdate(
        { userId },
        { $set: update },
        { returnDocument: 'after', runValidators: true },
      )
      .exec();
    if (!profile) throw this.notFound();
    return profile;
  }

  private notFound() {
    return new AppException(ErrorCode.INVESTOR_PROFILE_NOT_FOUND);
  }
}
