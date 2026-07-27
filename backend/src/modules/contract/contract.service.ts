import { Injectable } from '@nestjs/common';
import { PrismaService } from '@infra/database/prisma.service';

@Injectable()
export class ContractService {
  constructor(private readonly prisma: PrismaService) {}

  listForUser(userId: string) {
    return this.prisma.contract.findMany({
      orderBy: { createdAt: 'desc' },
      where: { userId },
    });
  }
}
