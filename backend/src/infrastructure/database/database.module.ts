import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DATABASE_MODELS } from './schemas/database.schemas';
import { MongoConnectionLogger } from './mongo-connection-logger.service';
import { TransactionManagerService } from './transaction/transaction-manager.service';

@Module({
  exports: [MongooseModule, TransactionManagerService],
  imports: [MongooseModule.forFeature(DATABASE_MODELS)],
  providers: [MongoConnectionLogger, TransactionManagerService],
})
export class DatabaseModule {}
