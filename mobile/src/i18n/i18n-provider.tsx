import { createContext, ReactNode, useContext, useMemo, useState } from 'react';

import en from '@/i18n/locales/en.json';
import vi from '@/i18n/locales/vi.json';
import { Locale, TranslationKey } from '@/i18n/types';

const translations = {
  en,
  vi,
} as const;

function getTranslationValue(translationsForLocale: unknown, key: TranslationKey): string | undefined {
  let value: unknown = translationsForLocale;

  for (const segment of key.split('.')) {
    if (!value || typeof value !== 'object') return undefined;
    value = (value as Record<string, unknown>)[segment];
  }

  return typeof value === 'string' ? value : undefined;
}

type I18nContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey, values?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>('vi');

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key, values) => {
        const template = getTranslationValue(translations[locale], key)
          ?? getTranslationValue(translations.en, key)
          ?? key;
        return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
          values?.[name] === undefined ? `{{${name}}}` : String(values[name]),
        );
      },
    }),
    [locale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);

  if (!context) {
    throw new Error('useI18n must be used within I18nProvider');
  }

  return context;
}
