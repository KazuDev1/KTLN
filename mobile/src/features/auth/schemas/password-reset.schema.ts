import { z } from 'zod';

import { isVietnamMobileNumber, normalizePhoneNumber } from '@/features/auth/utils/normalize-phone-number';

const phoneNumber = z
  .string()
  .trim()
  .min(1, 'Vui lòng nhập số điện thoại.')
  .refine(isVietnamMobileNumber, 'Số điện thoại Việt Nam không hợp lệ.')
  .transform(normalizePhoneNumber);

export const passwordResetRequestSchema = z.object({ phoneNumber });

// Step 1: Phone + OTP Verification (Màn hình 1: Quên mật khẩu)
export const passwordResetStep1Schema = z.object({
  otpCode: z.string().regex(/^\d{6}$/, 'Mã OTP gồm 6 chữ số.'),
  phoneNumber,
});

export type PasswordResetStep1Values = z.input<typeof passwordResetStep1Schema>;
export type PasswordResetStep1SubmitValues = z.output<typeof passwordResetStep1Schema>;

// Step 2: New Password + Confirm Password (Màn hình 2: Đặt lại mật khẩu)
export const passwordResetStep2Schema = z
  .object({
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới.'),
    password: z
      .string()
      .min(1, 'Vui lòng nhập mật khẩu mới.')
      .min(12, 'Mật khẩu cần tối thiểu 12 ký tự.')
      .regex(/[A-Z]/, 'Mật khẩu cần ít nhất 1 chữ cái in hoa (A-Z).')
      .regex(/[a-z]/, 'Mật khẩu cần ít nhất 1 chữ cái in thường (a-z).')
      .regex(/[0-9]/, 'Mật khẩu cần ít nhất 1 chữ số (0-9).')
      .regex(/[^A-Za-z0-9]/, 'Mật khẩu cần ít nhất 1 ký tự đặc biệt (!@#$%^&*).'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp.',
    path: ['confirmPassword'],
  });

export type PasswordResetStep2Values = z.input<typeof passwordResetStep2Schema>;
export type PasswordResetStep2SubmitValues = z.output<typeof passwordResetStep2Schema>;

// Complete confirm schema (compatible with backend input)
export const passwordResetConfirmSchema = z
  .object({
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới.'),
    otpCode: z.string().regex(/^\d{6}$/, 'Mã OTP gồm 6 chữ số.'),
    password: z
      .string()
      .min(1, 'Vui lòng nhập mật khẩu mới.')
      .min(12, 'Mật khẩu cần tối thiểu 12 ký tự.')
      .regex(/[A-Z]/, 'Mật khẩu cần ít nhất 1 chữ cái in hoa (A-Z).')
      .regex(/[a-z]/, 'Mật khẩu cần ít nhất 1 chữ cái in thường (a-z).')
      .regex(/[0-9]/, 'Mật khẩu cần ít nhất 1 chữ số (0-9).')
      .regex(/[^A-Za-z0-9]/, 'Mật khẩu cần ít nhất 1 ký tự đặc biệt (!@#$%^&*).'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp.',
    path: ['confirmPassword'],
  });

export type PasswordResetRequestValues = z.input<typeof passwordResetRequestSchema>;
export type PasswordResetRequestSubmitValues = z.output<typeof passwordResetRequestSchema>;
export type PasswordResetConfirmValues = z.input<typeof passwordResetConfirmSchema>;
export type PasswordResetConfirmSubmitValues = z.output<typeof passwordResetConfirmSchema>;

export const forgotPasswordSchema = z
  .object({
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới.'),
    otpCode: z.string().regex(/^\d{6}$/, 'Mã OTP gồm 6 chữ số.'),
    password: z
      .string()
      .min(1, 'Vui lòng nhập mật khẩu mới.')
      .min(12, 'Mật khẩu cần tối thiểu 12 ký tự.')
      .regex(/[A-Z]/, 'Mật khẩu cần ít nhất 1 chữ cái in hoa (A-Z).')
      .regex(/[a-z]/, 'Mật khẩu cần ít nhất 1 chữ cái in thường (a-z).')
      .regex(/[0-9]/, 'Mật khẩu cần ít nhất 1 chữ số (0-9).')
      .regex(/[^A-Za-z0-9]/, 'Mật khẩu cần ít nhất 1 ký tự đặc biệt (!@#$%^&*).'),
    phoneNumber,
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp.',
    path: ['confirmPassword'],
  });

export type ForgotPasswordFormValues = z.input<typeof forgotPasswordSchema>;
export type ForgotPasswordSubmitValues = z.output<typeof forgotPasswordSchema>;
