import { z } from 'zod';

import { TranslationKey } from '@/i18n/translations';
import { isVietnamMobileNumber, normalizePhoneNumber } from '@/features/auth/utils/normalize-phone-number';

type Translate = (key: TranslationKey) => string;

export function createLoginSchema(t: Translate) {
  return z.object({
    phoneNumber: z
      .string()
      .trim()
      .min(1, t('auth.validation.phoneRequired'))
      .refine(isVietnamMobileNumber, t('auth.validation.phoneInvalid'))
      .transform(normalizePhoneNumber),
    password: z
      .string()
      .min(1, t('auth.validation.passwordRequired'))
      .min(12, t('auth.validation.passwordMin')),
  });
}

export type LoginFormValues = z.input<ReturnType<typeof createLoginSchema>>;
export type LoginSubmitValues = z.output<ReturnType<typeof createLoginSchema>>;
