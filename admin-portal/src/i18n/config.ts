export const locales = ["en", "vi"] as const;
export const defaultLocale = "en";
export const localeCookieName = "admin_portal_locale";

export type AppLocale = (typeof locales)[number];

export function isAppLocale(value: string): value is AppLocale {
  return locales.includes(value as AppLocale);
}
