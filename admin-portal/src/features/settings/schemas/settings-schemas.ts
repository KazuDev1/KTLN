import { z } from "zod";

export const generalSchema = z.object({
  systemName: z.string().min(2),
  companyName: z.string().min(2),
  supportEmail: z.string().email(),
  supportPhone: z.string().min(6),
  companyAddress: z.string().min(5),
  website: z.string().url(),
  timezone: z.string(),
  dateFormat: z.string(),
  timeFormat: z.string(),
  currency: z.string(),
});

export const securitySchema = z.object({
  minLength: z.number().min(6).max(64),
  requireUppercase: z.boolean(),
  requireNumber: z.boolean(),
  requireSpecial: z.boolean(),
  passwordExpiration: z.number().min(0).max(365),
  sessionTimeout: z.number().min(5).max(1440),
  idleTimeout: z.number().min(1).max(1440),
  rememberLogin: z.boolean(),
  maxAttempts: z.number().min(1).max(20),
});

export const authSchema = z.object({
  jwtExpiration: z.number().min(1).max(1440),
  refreshTokenExpiration: z.number().min(1).max(365),
  singleSession: z.boolean(),
  enableMfa: z.boolean(),
  enableBiometric: z.boolean(),
  trustedDevices: z.boolean(),
});

export const notificationsSchema = z.object({
  email: z.object({
    newUser: z.boolean(),
    loanSubmitted: z.boolean(),
    loanApproved: z.boolean(),
    loanRejected: z.boolean(),
    ekycApproved: z.boolean(),
    ekycRejected: z.boolean(),
    riskAlert: z.boolean(),
    systemError: z.boolean(),
  }),
  sms: z.object({
    newUser: z.boolean(),
    loanSubmitted: z.boolean(),
    loanApproved: z.boolean(),
    loanRejected: z.boolean(),
    ekycApproved: z.boolean(),
    ekycRejected: z.boolean(),
    riskAlert: z.boolean(),
    systemError: z.boolean(),
  }),
  push: z.object({
    newUser: z.boolean(),
    loanSubmitted: z.boolean(),
    loanApproved: z.boolean(),
    loanRejected: z.boolean(),
    ekycApproved: z.boolean(),
    ekycRejected: z.boolean(),
    riskAlert: z.boolean(),
    systemError: z.boolean(),
  }),
  webhook: z.object({
    newUser: z.boolean(),
    loanSubmitted: z.boolean(),
    loanApproved: z.boolean(),
    loanRejected: z.boolean(),
    ekycApproved: z.boolean(),
    ekycRejected: z.boolean(),
    riskAlert: z.boolean(),
    systemError: z.boolean(),
  }),
});

export const appearanceSchema = z.object({
  theme: z.enum(["light", "dark", "system"]),
  density: z.enum(["compact", "comfortable"]),
  language: z.enum(["en", "vi"]),
});

export const localizationSchema = z.object({
  defaultLanguage: z.enum(["en", "vi"]),
  timezone: z.string(),
  regionalFormat: z.string(),
});
