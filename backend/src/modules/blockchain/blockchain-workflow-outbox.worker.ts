import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { BlockchainService } from './blockchain.service';

@Injectable()
export class BlockchainWorkflowOutboxWorkerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(
    BlockchainWorkflowOutboxWorkerService.name,
  );
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly blockchain: BlockchainService) {}

  onModuleInit() {
    if (
      process.env.NODE_ENV === 'test' ||
      process.env.BLOCKCHAIN_ENABLED !== 'true'
    ) {
      return;
    }
    const interval = Math.max(
      5_000,
      Number(process.env.BLOCKCHAIN_OUTBOX_POLL_INTERVAL_MS ?? 15_000),
    );
    this.timer = setInterval(() => void this.tick(), interval);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick() {
    if (this.running) return 0;
    this.running = true;
    try {
      return await this.blockchain.processPendingOutboxBatch(20);
    } catch {
      this.logger.warn('Blockchain workflow outbox worker tick failed');
      return 0;
    } finally {
      this.running = false;
    }
  }
}
