import en from './locales/en.json';

export const supportedLocales = ['en', 'vi'] as const;

export type Locale = (typeof supportedLocales)[number];

type Paths<T> = T extends object
  ? {
      [K in keyof T & (string | number)]: T[K] extends string
        ? `${K}`
        : `${K}.${Paths<T[K]>}`;
    }[keyof T & (string | number)]
  : never;

type TranslationsObject = typeof en;

export type TranslationKey = Paths<TranslationsObject>;
