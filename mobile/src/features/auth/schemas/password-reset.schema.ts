import { z } from 'zod';

import { isVietnamMobileNumber, normalizePhoneNumber } from '@/features/auth/utils/normalize-phone-number';

const phoneNumber = z
  .string()
  .trim()
  .min(1, 'Vui lòng nhập số điện thoại.')
  .refine(isVietnamMobileNumber, 'Số điện thoại Việt Nam không hợp lệ.')
  .transform(normalizePhoneNumber);

export const passwordResetRequestSchema = z.object({ phoneNumber });

export const passwordResetConfirmSchema = z
  .object({
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới.'),
    otpCode: z.string().regex(/^\d{6}$/, 'Mã OTP gồm 6 chữ số.'),
    password: z
      .string()
      .min(1, 'Vui lòng nhập mật khẩu mới.')
      .min(12, 'Mật khẩu cần tối thiểu 12 ký tự.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp.',
    path: ['confirmPassword'],
  });

export type PasswordResetRequestValues = z.input<typeof passwordResetRequestSchema>;
export type PasswordResetRequestSubmitValues = z.output<typeof passwordResetRequestSchema>;
export type PasswordResetConfirmValues = z.input<typeof passwordResetConfirmSchema>;
export type PasswordResetConfirmSubmitValues = z.output<typeof passwordResetConfirmSchema>;
