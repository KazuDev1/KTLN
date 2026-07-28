import { z } from 'zod';

import { TranslationKey } from '@/i18n/translations';

type Translate = (key: TranslationKey) => string;

export function createLoginSchema(t: Translate) {
  return z.object({
    phoneNumber: z
      .string()
      .trim()
      .min(1, t('auth.validation.phoneRequired'))
      .max(120, t('auth.validation.phoneInvalid')),
    password: z
      .string()
      .min(1, t('auth.validation.passwordRequired'))
      .min(1, t('auth.validation.passwordRequired')),
  });
}

export type LoginFormValues = z.input<ReturnType<typeof createLoginSchema>>;
export type LoginSubmitValues = z.output<ReturnType<typeof createLoginSchema>>;
