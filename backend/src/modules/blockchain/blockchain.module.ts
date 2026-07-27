import { Module } from '@nestjs/common';
import { BlockchainService } from './blockchain.service';

@Module({
  exports: [BlockchainService],
  providers: [BlockchainService],
})
export class BlockchainModule {}
