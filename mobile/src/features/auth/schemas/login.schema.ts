import { z } from 'zod';

import { TranslationKey } from '@/i18n/types';
import { isVietnamMobileNumber, normalizePhoneNumber } from '@/features/auth/utils/normalize-phone-number';

type Translate = (key: TranslationKey) => string;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmailOrVietnamPhone(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.includes('@')) {
    return EMAIL_REGEX.test(trimmed);
  }
  return isVietnamMobileNumber(trimmed);
}

export function createLoginSchema(t: Translate) {
  return z.object({
    phoneNumber: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập số điện thoại')
      .refine(isVietnamMobileNumber, 'Số điện thoại không hợp lệ')
      .transform(normalizePhoneNumber),
    password: z
      .string()
      .min(1, t('auth.validation.passwordRequired')),
  });
}

export type LoginFormValues = z.input<ReturnType<typeof createLoginSchema>>;
export type LoginSubmitValues = z.output<ReturnType<typeof createLoginSchema>>;
