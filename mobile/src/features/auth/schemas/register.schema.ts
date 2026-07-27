import { z } from 'zod';

import { TranslationKey } from '@/i18n/translations';
import { isVietnamMobileNumber, normalizePhoneNumber } from '@/features/auth/utils/normalize-phone-number';

type Translate = (key: TranslationKey) => string;

export function createRegisterSchema(t: Translate) {
  return z
    .object({
      fullName: z
        .string()
        .trim()
        .min(1, t('auth.validation.fullNameRequired'))
        .min(2, t('auth.validation.fullNameMin'))
        .max(100, t('auth.validation.fullNameMax')),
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
      confirmPassword: z.string().min(1, t('auth.validation.confirmPasswordRequired')),
      acceptedTerms: z.boolean().refine((value) => value, t('auth.validation.termsRequired')),
    })
    .refine((values) => values.password === values.confirmPassword, {
      message: t('auth.validation.passwordMismatch'),
      path: ['confirmPassword'],
    })
    .transform(({ confirmPassword, ...values }) => values);
}

export type RegisterFormValues = z.input<ReturnType<typeof createRegisterSchema>>;
export type RegisterSubmitValues = z.output<ReturnType<typeof createRegisterSchema>>;
