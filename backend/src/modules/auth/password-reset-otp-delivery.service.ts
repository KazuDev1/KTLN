import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createLogger } from '@common/logger';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

type PasswordResetOtpDeliveryInput = {
  expiresInSeconds: number;
  otp: string;
  phoneNumber: string;
  resetRequestId: string;
};

@Injectable()
export class PasswordResetOtpDeliveryService {
  private readonly logger = createLogger(PasswordResetOtpDeliveryService);

  constructor(private readonly config: ConfigService) {}

  async deliver(input: PasswordResetOtpDeliveryInput): Promise<void> {
    if (this.config.get<boolean>('auth.testOtpEnabled') === true) {
      return;
    }

    const endpoint = this.config.get<string>(
      'auth.passwordResetOtpDeliveryUrl',
    );
    const apiKey = this.config.get<string>(
      'auth.passwordResetOtpDeliveryApiKey',
    );
    if (!endpoint || !apiKey) {
      throw new AppException(ErrorCode.PASSWORD_RESET_UNAVAILABLE);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(endpoint, {
        body: JSON.stringify({
          expiresInSeconds: input.expiresInSeconds,
          otp: input.otp,
          phoneNumber: input.phoneNumber,
          purpose: 'PASSWORD_RESET',
          resetRequestId: input.resetRequestId,
        }),
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': apiKey,
        },
        method: 'POST',
        signal: controller.signal,
      });
      if (!response.ok) {
        this.logger.error(
          '[PasswordResetOtpDelivery] provider rejected request status=[redacted]',
        );
        throw new AppException(ErrorCode.PASSWORD_RESET_UNAVAILABLE);
      }
    } catch (error) {
      if (error instanceof AppException) throw error;
      this.logger.error('[PasswordResetOtpDelivery] provider request failed');
      throw new AppException(ErrorCode.PASSWORD_RESET_UNAVAILABLE);
    } finally {
      clearTimeout(timeout);
    }
  }
}
