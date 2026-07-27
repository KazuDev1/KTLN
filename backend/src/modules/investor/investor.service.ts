import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@infra/database/prisma.service';
import { UpdateInvestorProfileDto } from './dto/update-investor-profile.dto';

@Injectable()
export class InvestorService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string) {
    const profile = await this.prisma.investorProfile.findUnique({
      include: {
        user: {
          select: {
            ekycStatus: true,
            fullName: true,
            phoneNumber: true,
            status: true,
          },
        },
      },
      where: { userId },
    });
    if (!profile) throw this.notFound();
    return profile;
  }

  async updateProfile(userId: string, input: UpdateInvestorProfileDto) {
    const profile = await this.prisma.investorProfile.findUnique({
      where: { userId },
    });
    if (!profile) throw this.notFound();
    return this.prisma.investorProfile.update({
      data: {
        ...input,
        bankVerifiedAt: input.bankAccount || input.bankName ? null : undefined,
        riskAssessmentAt: input.riskTolerance ? new Date() : undefined,
      },
      where: { userId },
    });
  }

  private notFound() {
    return new NotFoundException({
      error: 'INVESTOR_PROFILE_NOT_FOUND',
      message: 'Investor profile was not found',
    });
  }
}
