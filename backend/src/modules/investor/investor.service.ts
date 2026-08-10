import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from '@modules/users/schemas/user.schema';
import { UpdateInvestorProfileDto } from './dto/update-investor-profile.dto';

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
    return new NotFoundException({
      error: 'INVESTOR_PROFILE_NOT_FOUND',
      message: 'Investor profile was not found',
    });
  }
}
import { InvestorProfile } from './schemas/investor-profile.schema';
