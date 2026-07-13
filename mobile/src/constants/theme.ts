/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

import { appThemes } from '@/theme/tokens';

export const Colors = {
  light: {
    text: appThemes.light.foreground,
    background: appThemes.light.background,
    backgroundElement: appThemes.light.surface,
    backgroundSelected: '#E6F2FF',
    textSecondary: appThemes.light.mutedForeground,
    surface: appThemes.light.surface,
    surfaceElevated: appThemes.light.surfaceElevated,
    foreground: appThemes.light.foreground,
    mutedForeground: appThemes.light.mutedForeground,
    primary: appThemes.light.primary,
    primaryForeground: appThemes.light.primaryForeground,
    border: appThemes.light.border,
    input: appThemes.light.input,
    inputForeground: appThemes.light.inputForeground,
    destructive: appThemes.light.destructive,
    destructiveForeground: appThemes.light.destructiveForeground,
    success: appThemes.light.success,
    warning: appThemes.light.warning,
    focusRing: appThemes.light.focusRing,
    shadow: appThemes.light.shadow,
  },
  dark: {
    text: appThemes.dark.foreground,
    background: appThemes.dark.background,
    backgroundElement: appThemes.dark.surface,
    backgroundSelected: '#172B45',
    textSecondary: appThemes.dark.mutedForeground,
    surface: appThemes.dark.surface,
    surfaceElevated: appThemes.dark.surfaceElevated,
    foreground: appThemes.dark.foreground,
    mutedForeground: appThemes.dark.mutedForeground,
    primary: appThemes.dark.primary,
    primaryForeground: appThemes.dark.primaryForeground,
    border: appThemes.dark.border,
    input: appThemes.dark.input,
    inputForeground: appThemes.dark.inputForeground,
    destructive: appThemes.dark.destructive,
    destructiveForeground: appThemes.dark.destructiveForeground,
    success: appThemes.dark.success,
    warning: appThemes.dark.warning,
    focusRing: appThemes.dark.focusRing,
    shadow: appThemes.dark.shadow,
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
