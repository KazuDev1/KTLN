import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@infra/database/prisma.service';
import { UpdateBorrowerProfileDto } from './dto/update-borrower-profile.dto';

@Injectable()
export class BorrowerService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string) {
    const profile = await this.prisma.borrowerProfile.findUnique({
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

  async updateProfile(userId: string, input: UpdateBorrowerProfileDto) {
    const profile = await this.prisma.borrowerProfile.findUnique({
      where: { userId },
    });
    if (!profile) throw this.notFound();
    return this.prisma.borrowerProfile.update({
      data: input,
      where: { userId },
    });
  }

  private notFound() {
    return new NotFoundException({
      error: 'BORROWER_PROFILE_NOT_FOUND',
      message: 'Borrower profile was not found',
    });
  }
}
