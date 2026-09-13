import { z } from 'zod';

import { TranslationKey } from '@/i18n/types';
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
        .min(12, t('auth.validation.passwordMin'))
        .regex(/[A-Z]/, 'Mật khẩu cần ít nhất 1 chữ cái in hoa (A-Z).')
        .regex(/[a-z]/, 'Mật khẩu cần ít nhất 1 chữ cái in thường (a-z).')
        .regex(/[0-9]/, 'Mật khẩu cần ít nhất 1 chữ số (0-9).')
        .regex(/[^A-Za-z0-9]/, 'Mật khẩu cần ít nhất 1 ký tự đặc biệt (!@#$%^&*).'),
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
