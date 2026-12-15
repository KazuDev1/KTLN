import type { ConfigService } from '@nestjs/config';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';

export function getEncryptionKey(config: ConfigService): string {
  const configured =
    config.get<string>('auth.smartOtpEncryptionKey')?.trim() ||
    process.env.SMART_OTP_ENCRYPTION_KEY?.trim();
  if (!configured) {
    throw new AppException(ErrorCode.VALIDATION_ERROR, {
      message: 'Thiếu khóa mã hóa SMART_OTP_ENCRYPTION_KEY trên máy chủ.',
    });
  }
  return configured;
}
