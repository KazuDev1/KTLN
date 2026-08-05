import { createContext, ReactNode, useContext, useMemo, useState } from 'react';

import en from '@/i18n/locales/en.json';
import vi from '@/i18n/locales/vi.json';
import { Locale, TranslationKey, supportedLocales } from '@/i18n/types';

const translations = {
  en,
  vi,
} as const;

type I18nContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey) => string;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>('vi');

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key) => {
        const keys = key.split('.');
        
        let current: any = translations[locale];
        for (const k of keys) {
          if (current === undefined || current === null) break;
          current = current[k];
        }
        if (typeof current === 'string') {
          return current;
        }

        let fallback: any = translations.en;
        for (const k of keys) {
          if (fallback === undefined || fallback === null) break;
          fallback = fallback[k];
        }
        return typeof fallback === 'string' ? fallback : key;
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

export { supportedLocales };
