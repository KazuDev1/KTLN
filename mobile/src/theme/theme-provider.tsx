import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';
import { FONT_OPTIONS, loadFontFamily, type FontId, type FontPreference } from './fonts';

const THEME_STORAGE_KEY = 'app_theme';
const FONT_STORAGE_KEY = 'app_font';
const DEFAULT_FONT: FontId = 'roboto';

export type ThemeMode = 'light' | 'dark' | 'system';

type ThemeContextValue = {
  isDark: boolean;
  mode: ThemeMode;
  resolvedMode: 'light' | 'dark';
  setMode: (mode: ThemeMode) => void;
  font: FontPreference;
  activeFont: Exclude<FontPreference, 'system'> | null;
  setFont: (font: FontPreference) => void;
  theme: (typeof Colors)[keyof typeof Colors];
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function AppThemeProvider({ children }: PropsWithChildren) {
  const systemColorScheme = useColorScheme();
  const [mode, setStoredMode] = useState<ThemeMode>('system');
  const [font, setStoredFont] = useState<FontPreference | null>(null);
  const [loadedFont, setLoadedFont] = useState<FontId | null>(null);
  const [isReady, setIsReady] = useState(false);
  const resolvedMode = mode === 'system' ? (systemColorScheme === 'dark' ? 'dark' : 'light') : mode;

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        const [savedMode, savedFont] = await Promise.all([
          SecureStore.getItemAsync(THEME_STORAGE_KEY).catch(() => null),
          SecureStore.getItemAsync(FONT_STORAGE_KEY).catch(() => null),
        ]);
        if (!active) return;
        if (isThemeMode(savedMode)) setStoredMode(savedMode);
        const savedOption = FONT_OPTIONS.find(({ id }) => id === savedFont);
        const preference: FontPreference = savedFont === 'system' ? 'system' : (savedOption?.id ?? DEFAULT_FONT);
        setStoredFont((current) => current ?? preference);
        if (preference !== 'system') {
          await loadFontFamily(preference)
            .then(() => {
              if (active) setLoadedFont(preference);
            })
            .catch(() => undefined);
        }
      } finally {
        if (active) setIsReady(true);
      }
    };
    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isReady || !font || font === 'system' || font === loadedFont) return;
    let active = true;
    void loadFontFamily(font).then(() => {
      if (active) setLoadedFont(font);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [font, isReady, loadedFont]);

  const setMode = useCallback((nextMode: ThemeMode) => {
    setStoredMode(nextMode);
    void SecureStore.setItemAsync(THEME_STORAGE_KEY, nextMode);
  }, []);

  const setFont = useCallback((nextFont: FontPreference) => {
    setStoredFont(nextFont);
    void SecureStore.setItemAsync(FONT_STORAGE_KEY, nextFont).catch(() => {});
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      isDark: resolvedMode === 'dark',
      mode,
      resolvedMode,
      setMode,
      font: font ?? DEFAULT_FONT,
      activeFont: font === 'system' ? null : loadedFont,
      setFont,
      theme: Colors[resolvedMode],
    }),
    [mode, resolvedMode, setMode, font, loadedFont, setFont],
  );

  if (!isReady) return null;

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useAppTheme must be used inside AppThemeProvider');
  return context;
}
