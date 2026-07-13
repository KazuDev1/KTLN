import { Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { TransactionManagerService } from './transaction/transaction-manager.service';

@Module({
  exports: [PrismaService, TransactionManagerService],
  providers: [PrismaService, TransactionManagerService],
})
export class DatabaseModule {}
