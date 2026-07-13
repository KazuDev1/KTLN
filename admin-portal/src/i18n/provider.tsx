"use client";

import { NextIntlClientProvider, type AbstractIntlMessages } from "next-intl";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { defaultLocale, isAppLocale, localeCookieName, type AppLocale } from "./config";
import { loadMessages } from "./request";

interface LocaleContextValue {
  locale: AppLocale;
  setLocale: (locale: AppLocale) => void;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

function detectLocale(): AppLocale {
  if (typeof window === "undefined") {
    return defaultLocale;
  }

  const storedLocale = window.localStorage.getItem(localeCookieName);

  if (storedLocale && isAppLocale(storedLocale)) {
    return storedLocale;
  }

  const cookieLocale = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(`${localeCookieName}=`))
    ?.split("=")[1];

  if (cookieLocale && isAppLocale(cookieLocale)) {
    return cookieLocale;
  }

  const browserLocale = navigator.language.split("-")[0];

  return isAppLocale(browserLocale) ? browserLocale : defaultLocale;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(defaultLocale);
  const [hasDetectedLocale, setHasDetectedLocale] = useState(false);
  const [messages, setMessages] = useState<AbstractIntlMessages | null>(null);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const detectedLocale = detectLocale();

      setLocaleState(detectedLocale);
      setHasDetectedLocale(true);
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    let active = true;

    loadMessages(locale).then((nextMessages) => {
      if (active) {
        setMessages(nextMessages);
      }
    });

    return () => {
      active = false;
    };
  }, [locale]);

  useEffect(() => {
    if (!hasDetectedLocale) {
      return;
    }

    document.documentElement.lang = locale;
    window.localStorage.setItem(localeCookieName, locale);
    document.cookie = `${localeCookieName}=${locale}; path=/; max-age=31536000; SameSite=Lax`;
  }, [hasDetectedLocale, locale]);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale: (nextLocale) => {
        setHasDetectedLocale(true);
        setLocaleState(nextLocale);
      },
    }),
    [locale],
  );

  if (!messages) {
    return null;
  }

  return (
    <LocaleContext.Provider value={value}>
      <NextIntlClientProvider locale={locale} messages={messages}>
        {children}
      </NextIntlClientProvider>
    </LocaleContext.Provider>
  );
}

export function useLocalePreference() {
  const context = useContext(LocaleContext);

  if (!context) {
    throw new Error("useLocalePreference must be used within I18nProvider");
  }

  return context;
}
