import { OperationsController } from './operations.controller';
import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

@Module({
  controllers: [HealthController, OperationsController],
  providers: [HealthService],
})
export class HealthModule {}
