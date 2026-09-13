import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { RequestWithUser } from '@common/interfaces/request-with-user.interface';
import {
  SECURITY_RATE_LIMIT_KEY,
  type RateLimitIdentifier,
  type SecurityRateLimitBucket,
} from './security-rate-limit.decorator';
import { SecurityRateLimitService } from './security-rate-limit.service';

@Injectable()
export class SecurityRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rateLimits: SecurityRateLimitService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const buckets = this.reflector.getAllAndOverride<SecurityRateLimitBucket[]>(
      SECURITY_RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!buckets?.length) return true;

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    for (const bucket of buckets) {
      const fingerprint = bucket.identifiers
        .map((identifier) => this.identifierValue(request, identifier))
        .join('|');
      if (!(await this.rateLimits.consume(bucket, fingerprint))) {
        throw new AppException(ErrorCode.RATE_LIMITED);
      }
    }
    return true;
  }

  private identifierValue(
    request: RequestWithUser,
    identifier: RateLimitIdentifier,
  ): string {
    if (identifier === 'ip') {
      return this.normalize(request.ip ?? request.socket.remoteAddress);
    }
    if (identifier === 'user') return this.normalize(request.user?.id);

    const [source, field] = identifier.split('.', 2) as [
      'body' | 'param',
      string,
    ];
    const values = source === 'body' ? request.body : request.params;
    return this.normalize(values?.[field]);
  }

  private normalize(value: unknown): string {
    if (typeof value !== 'string' && typeof value !== 'number') {
      return 'anonymous';
    }
    return String(value).trim().toLowerCase().slice(0, 256) || 'anonymous';
  }
}
