export type AppColorScheme = 'light' | 'dark';

export type AppTheme = {
  background: string;
  surface: string;
  surfaceElevated: string;
  foreground: string;
  mutedForeground: string;
  primary: string;
  primaryLight: string;
  primaryForeground: string;
  border: string;
  divider: string;
  input: string;
  inputForeground: string;
  placeholder: string;
  destructive: string;
  destructiveForeground: string;
  success: string;
  warning: string;
  info: string;
  focusRing: string;
  shadow: string;
  overlay: string;
};

export const appThemes: Record<AppColorScheme, AppTheme> = {
  light: {
    background: '#F8F9FF',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    foreground: '#0F0F0F',
    mutedForeground: '#6B7280',
    primary: '#7C3AED',
    primaryLight: '#EDE9FE',
    primaryForeground: '#FFFFFF',
    border: '#E5E7EB',
    divider: '#E5E7EB',
    input: '#FFFFFF',
    inputForeground: '#0F0F0F',
    placeholder: '#9CA3AF',
    destructive: '#EF4444',
    destructiveForeground: '#FFFFFF',
    success: '#10B981',
    warning: '#F59E0B',
    info: '#3B82F6',
    focusRing: '#A78BFA',
    shadow: '#111827',
    overlay: 'rgba(15, 15, 15, 0.56)',
  },
  dark: {
    background: '#0B0F1A',
    surface: '#111827',
    surfaceElevated: '#111827',
    foreground: '#F9FAFB',
    mutedForeground: '#9CA3AF',
    primary: '#8B5CF6',
    primaryLight: '#1E1B4B',
    primaryForeground: '#FFFFFF',
    border: '#1F2937',
    divider: '#1F2937',
    input: '#0F172A',
    inputForeground: '#F9FAFB',
    placeholder: '#6B7280',
    destructive: '#FF4444',
    destructiveForeground: '#FFFFFF',
    success: '#10B981',
    warning: '#F59E0B',
    info: '#3B82F6',
    focusRing: '#A78BFA',
    shadow: '#020617',
    overlay: 'rgba(2, 6, 23, 0.72)',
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

export const typography = {
  fontSize: {
    xs: 11,
    sm: 12,
    base: 13,
    lg: 14,
    xl: 13,
    display: 24,
  },
  fontWeight: {
    regular: '400',
    medium: '500',
    semiBold: '600',
    bold: '700',
    extraBold: '800',
    black: '900',
  },
} as const;

export const iconSizes = {
  sm: 15,
  base: 16,
  lg: 18,
  xl: 22,
  xxl: 26,
} as const;
