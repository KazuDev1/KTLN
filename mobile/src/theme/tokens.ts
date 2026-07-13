export type AppColorScheme = 'light' | 'dark';

export type AppTheme = {
  background: string;
  surface: string;
  surfaceElevated: string;
  foreground: string;
  mutedForeground: string;
  primary: string;
  primaryForeground: string;
  border: string;
  input: string;
  inputForeground: string;
  destructive: string;
  destructiveForeground: string;
  success: string;
  warning: string;
  focusRing: string;
  shadow: string;
};

export const appThemes: Record<AppColorScheme, AppTheme> = {
  light: {
    background: '#F4F8FB',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    foreground: '#07111F',
    mutedForeground: '#617086',
    primary: '#0B84FF',
    primaryForeground: '#FFFFFF',
    border: '#D8E2EC',
    input: '#EEF4FA',
    inputForeground: '#07111F',
    destructive: '#D92D20',
    destructiveForeground: '#FFFFFF',
    success: '#067647',
    warning: '#B54708',
    focusRing: '#6DBBFF',
    shadow: '#142033',
  },
  dark: {
    background: '#07111F',
    surface: '#0B1627',
    surfaceElevated: '#111F33',
    foreground: '#F5F9FF',
    mutedForeground: '#9BA9BC',
    primary: '#63B3FF',
    primaryForeground: '#06101E',
    border: '#23344D',
    input: '#0E1B2D',
    inputForeground: '#F5F9FF',
    destructive: '#FF6B6B',
    destructiveForeground: '#200507',
    success: '#4FD18B',
    warning: '#F5B84B',
    focusRing: '#7CC7FF',
    shadow: '#020711',
  },
};

export const radii = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 28,
} as const;

export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

export const maxFormWidth = 440;
