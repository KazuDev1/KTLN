import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'crypto';
import { Model } from 'mongoose';
import { SecurityRateLimitBucket } from './security-rate-limit.decorator';
import { SecurityRateLimitRecord } from './schemas/security-rate-limit.schema';

@Injectable()
export class SecurityRateLimitService implements OnModuleInit {
  constructor(
    @InjectModel(SecurityRateLimitRecord.name)
    private readonly records: Model<SecurityRateLimitRecord>,
  ) {}

  async onModuleInit() {
    if (process.env.NODE_ENV !== 'production') return;
    const { toCreate } = await this.records.diffIndexes();
    if (toCreate.length) {
      throw new Error(
        'Required security_rate_limits indexes are missing or incompatible. Run npm run check:mongo-indexes before deployment.',
      );
    }
  }

  async consume(
    bucket: SecurityRateLimitBucket,
    fingerprint: string,
  ): Promise<boolean> {
    const bucketHash = createHash('sha256')
      .update(`${bucket.key}:${fingerprint}`)
      .digest('base64url');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + bucket.ttlSeconds * 1000);

    const active = await this.records
      .findOneAndUpdate(
        {
          bucketHash,
          count: { $lt: bucket.limit },
          expiresAt: { $gt: now },
        },
        { $inc: { count: 1 } },
        { returnDocument: 'after' },
      )
      .exec();
    if (active) return true;

    const reset = await this.records
      .findOneAndUpdate(
        {
          bucketHash,
          $or: [
            { expiresAt: { $lte: now } },
            { expiresAt: { $exists: false } },
          ],
        },
        { $set: { count: 1, expiresAt } },
        { returnDocument: 'after' },
      )
      .exec();
    if (reset) return true;

    const existing = await this.records.findOne({ bucketHash }).exec();
    if (existing) return false;

    try {
      await this.records.create({ bucketHash, count: 1, expiresAt });
      return true;
    } catch (error: unknown) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const concurrent = await this.records
        .findOneAndUpdate(
          {
            bucketHash,
            count: { $lt: bucket.limit },
            expiresAt: { $gt: now },
          },
          { $inc: { count: 1 } },
          { returnDocument: 'after' },
        )
        .exec();
      return Boolean(concurrent);
    }
  }
}
