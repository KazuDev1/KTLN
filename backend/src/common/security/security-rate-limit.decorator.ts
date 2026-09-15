import { SetMetadata } from '@nestjs/common';

export type RateLimitIdentifier =
  | 'ip'
  | 'user'
  | `body.${string}`
  | `param.${string}`;

export interface SecurityRateLimitBucket {
  identifiers: RateLimitIdentifier[];
  key: string;
  limit: number;
  ttlSeconds: number;
}

export const SECURITY_RATE_LIMIT_KEY = 'securityRateLimit';

export const SecurityRateLimit = (...buckets: SecurityRateLimitBucket[]) =>
  SetMetadata(SECURITY_RATE_LIMIT_KEY, buckets);
