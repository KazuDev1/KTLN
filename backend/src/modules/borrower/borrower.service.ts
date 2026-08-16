import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { toDecimal128 } from '@common/utils/decimal.util';
import { User } from '@modules/users/schemas/user.schema';
import { BorrowerProfile } from './schemas/borrower-profile.schema';
import { UpdateBorrowerProfileDto } from './dto/update-borrower-profile.dto';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

@Injectable()
export class BorrowerService {
  constructor(
    @InjectModel(BorrowerProfile.name)
    private readonly profiles: Model<BorrowerProfile>,
    @InjectModel(User.name)
    private readonly users: Model<User>,
  ) {}

  async getProfile(userId: string) {
    const [profile, user] = await Promise.all([
      this.profiles.findOne({ userId }).exec(),
      this.users
        .findOne({ id: userId })
        .select('dateOfBirth ekycStatus fullName phoneNumber status -_id')
        .lean()
        .exec(),
    ]);
    if (!profile) throw this.notFound();
    return { ...profile.toJSON(), user };
  }

  async updateProfile(userId: string, input: UpdateBorrowerProfileDto) {
    const update: Record<string, unknown> = {};
    if (input.employmentStatus !== undefined) {
      update.employmentStatus = input.employmentStatus;
    }
    if (input.employerName !== undefined)
      update.employerName = input.employerName;
    if (input.monthlyIncome !== undefined) {
      update.monthlyIncome = toDecimal128(input.monthlyIncome);
    }
    if (input.homeOwnership !== undefined) {
      update.homeOwnership = input.homeOwnership;
    }
    if (input.employmentLengthYears !== undefined) {
      update.employmentLengthYears = input.employmentLengthYears;
    }
    if (input.hasPriorDefault !== undefined) {
      update.hasPriorDefault = input.hasPriorDefault;
    }
    if (input.creditHistoryLengthYears !== undefined) {
      update.creditHistoryLengthYears = input.creditHistoryLengthYears;
    }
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
    return new AppException(ErrorCode.BORROWER_PROFILE_NOT_FOUND);
  }
}
