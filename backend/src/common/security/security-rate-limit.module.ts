import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  SecurityRateLimitRecord,
  SecurityRateLimitRecordSchema,
} from './schemas/security-rate-limit.schema';
import { SecurityRateLimitGuard } from './security-rate-limit.guard';
import { SecurityRateLimitService } from './security-rate-limit.service';

@Global()
@Module({
  exports: [SecurityRateLimitGuard, SecurityRateLimitService],
  imports: [
    MongooseModule.forFeature([
      {
        name: SecurityRateLimitRecord.name,
        schema: SecurityRateLimitRecordSchema,
      },
    ]),
  ],
  providers: [SecurityRateLimitGuard, SecurityRateLimitService],
})
export class SecurityRateLimitModule {}
