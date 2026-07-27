import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@infra/database/prisma.service';

@Injectable()
export class AiCreditService {
  constructor(private readonly prisma: PrismaService) {}

  async getBorrowerScore(userId: string) {
    const profile = await this.prisma.borrowerProfile.findUnique({
      select: { creditScore: true, creditScoreUpdatedAt: true },
      where: { userId },
    });
    if (!profile) {
      throw new NotFoundException({
        error: 'BORROWER_PROFILE_NOT_FOUND',
        message: 'Borrower profile was not found',
      });
    }
    return profile;
  }
}
