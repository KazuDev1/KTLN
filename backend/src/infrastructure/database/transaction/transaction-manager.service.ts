import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';

export type TransactionClient = Prisma.TransactionClient;

@Injectable()
export class TransactionManagerService {
  constructor(private readonly prisma: PrismaService) {}

  runInTransaction<T>(
    callback: (transaction: TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(callback);
  }
}
