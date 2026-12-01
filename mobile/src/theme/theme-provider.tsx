import * as SecureStore from 'expo-secure-store';
import { useFonts } from 'expo-font';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';
import { FONT_ASSETS, FONT_OPTIONS, type FontPreference } from './fonts';

const THEME_STORAGE_KEY = 'app_theme';
const FONT_STORAGE_KEY = 'app_font';

export type ThemeMode = 'light' | 'dark' | 'system';

type ThemeContextValue = {
  isDark: boolean;
  mode: ThemeMode;
  resolvedMode: 'light' | 'dark';
  setMode: (mode: ThemeMode) => void;
  font: FontPreference;
  activeFont: Exclude<FontPreference, 'system'> | null;
  fontsLoaded: boolean;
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
  const [font, setStoredFont] = useState<FontPreference>('lora');
  const [fontsLoaded] = useFonts(FONT_ASSETS);
  const resolvedMode = mode === 'system' ? (systemColorScheme === 'dark' ? 'dark' : 'light') : mode;

  useEffect(() => {
    void SecureStore.getItemAsync(THEME_STORAGE_KEY).then((savedMode) => {
      if (isThemeMode(savedMode)) setStoredMode(savedMode);
    });
    void SecureStore.getItemAsync(FONT_STORAGE_KEY).then((savedFont) => {
      const option = FONT_OPTIONS.find(({ id }) => id === savedFont);
      if (savedFont === 'system') setStoredFont(savedFont);
      else if (option) setStoredFont(option.id);
    }).catch(() => {});
  }, []);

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
      font,
      activeFont: fontsLoaded && font !== 'system' ? font : null,
      fontsLoaded,
      setFont,
      theme: Colors[resolvedMode],
    }),
    [mode, resolvedMode, setMode, font, fontsLoaded, setFont],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useAppTheme must be used inside AppThemeProvider');
  return context;
}
