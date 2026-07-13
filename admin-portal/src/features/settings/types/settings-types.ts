import { z } from "zod";
import {
  generalSchema,
  securitySchema,
  authSchema,
  notificationsSchema,
  appearanceSchema,
  localizationSchema,
} from "../schemas/settings-schemas";

export type GeneralSettings = z.infer<typeof generalSchema>;
export type SecuritySettings = z.infer<typeof securitySchema>;
export type AuthSettings = z.infer<typeof authSchema>;
export type NotificationSettings = z.infer<typeof notificationsSchema>;
export type AppearanceSettings = z.infer<typeof appearanceSchema>;
export type LocalizationSettings = z.infer<typeof localizationSchema>;
