import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

import en from '@/i18n/locales/en.json';
import vi from '@/i18n/locales/vi.json';
import { Locale, supportedLocales, TranslationKey } from '@/i18n/types';

const translations = {
  en,
  vi,
} as const;

const LOCALE_STORAGE_KEY = 'p2p_locale';
const MISSING_TRANSLATION_FALLBACK = '—';

function isSupportedLocale(value: string | null): value is Locale {
  return value !== null && (supportedLocales as readonly string[]).includes(value);
}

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
  const [locale, setLocaleState] = useState<Locale>('vi');

  useEffect(() => {
    let mounted = true;

    void SecureStore.getItemAsync(LOCALE_STORAGE_KEY)
      .then((storedLocale) => {
        if (mounted && isSupportedLocale(storedLocale)) {
          setLocaleState(storedLocale);
        }
      })
      .catch(() => undefined);

    return () => {
      mounted = false;
    };
  }, []);

  const setLocale = useCallback((nextLocale: Locale) => {
    setLocaleState(nextLocale);
    void SecureStore.setItemAsync(LOCALE_STORAGE_KEY, nextLocale).catch(() => undefined);
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key, values) => {
        const template = getTranslationValue(translations[locale], key)
          ?? getTranslationValue(translations.en, key)
          ?? MISSING_TRANSLATION_FALLBACK;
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
