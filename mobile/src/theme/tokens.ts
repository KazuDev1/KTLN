export type AppColorScheme = 'light' | 'dark';

export const fintechPalette = {
  platinum: {
    50: '#FDFCF9',
    100: '#FAF6EE',
    200: '#F4ECE0',
    300: '#EAE0CE',
    400: '#D8C8AF',
    500: '#BCA88C',
  },
  gold: {
    50: '#FFFDF9',
    100: '#FEF5E3',
    200: '#FCE6B5',
    300: '#F8D388',
    400: '#F5BE60',
    500: '#F0A738',
    600: '#D2881A',
    700: '#B06B0E',
    800: '#8E4E08',
    900: '#6A3405',
  },
  amber: {
    50: '#FFFBEB',
    100: '#FEF3C7',
    200: '#FDE68A',
    300: '#FCD34D',
    400: '#FBBF24',
    500: '#F59E0B',
    600: '#D97706',
    700: '#B45309',
  },
  ocean: {
    50: '#F0F9FF',
    100: '#E0F2FE',
    200: '#BAE6FD',
    300: '#7DD3FC',
    400: '#38BDF8',
    500: '#0284C7',
    600: '#0369A1',
    700: '#075985',
    800: '#0C4A6E',
    900: '#082F49',
  },
  emerald: {
    50: '#ECFDF5',
    100: '#D1FAE5',
    200: '#A7F3D0',
    300: '#6EE7B7',
    400: '#34D399',
    500: '#10B981',
    600: '#059669',
    700: '#047857',
    800: '#065F46',
    900: '#064E3B',
  },
  rose: {
    50: '#FDF2F8',
    100: '#FCE7F3',
    200: '#FBCFE8',
    300: '#F9A8D4',
    400: '#F472B6',
    500: '#EC4899',
    600: '#DB2777',
    700: '#BE185D',
    800: '#9D174D',
    900: '#831843',
  },
  blue: {
    50: '#EFF6FF',
    100: '#DBEAFE',
    200: '#BFDBFE',
    300: '#93C5FD',
    400: '#60A5FA',
    500: '#3B82F6',
    600: '#2563EB',
    700: '#1D4ED8',
    800: '#1E40AF',
    900: '#1E3A8A',
  },
  slate: {
    50: '#F8FAFC',
    100: '#F1F5F9',
    200: '#E2E8F0',
    300: '#CBD5E1',
    400: '#94A3B8',
    500: '#64748B',
    600: '#475569',
    700: '#334155',
    800: '#1E293B',
    900: '#0F172A',
    950: '#020617',
  },
  gradients: {
    primary: ['#F8D388', '#F0A738', '#D2881A'] as [string, string, string],
    platinumGold: ['#FCE6B5', '#F0A738'] as [string, string],
    secondary: ['#64748B', '#334155'] as [string, string],
    tertiary: ['#F472B6', '#DB2777'] as [string, string],
    disabled: ['#EFE7D8', '#D8CBB6'] as [string, string],
    hero: ['#F8D388', '#D2881A'] as [string, string],
  },
} as const;

export type AppTheme = {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceWarm: string;
  foreground: string;
  mutedForeground: string;
  primary: string;
  primaryLight: string;
  primaryDark: string;
  primaryForeground: string;
  secondary: string;
  secondaryLight: string;
  secondaryDark: string;
  secondaryForeground: string;
  tertiary: string;
  tertiaryLight: string;
  tertiaryDark: string;
  tertiaryForeground: string;
  border: string;
  borderWarm: string;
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
  gradientPrimary: readonly [string, string, ...string[]];
  gradientSecondary: readonly [string, string, ...string[]];
  gradientTertiary: readonly [string, string, ...string[]];
  gradientDisabled: readonly [string, string, ...string[]];
};

export const appThemes: Record<AppColorScheme, AppTheme> = {
  light: {
    background: fintechPalette.slate[50],
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceWarm: fintechPalette.gold[100],
    foreground: fintechPalette.slate[900],
    mutedForeground: fintechPalette.slate[500],
    primary: fintechPalette.gold[500],
    primaryLight: fintechPalette.gold[100],
    primaryDark: fintechPalette.gold[600],
    primaryForeground: '#FFFFFF',
    secondary: fintechPalette.slate[600],
    secondaryLight: fintechPalette.slate[100],
    secondaryDark: fintechPalette.slate[800],
    secondaryForeground: fintechPalette.blue[500],
    tertiary: fintechPalette.rose[600],
    tertiaryLight: fintechPalette.rose[100],
    tertiaryDark: fintechPalette.rose[700],
    tertiaryForeground: '#FFFFFF',
    border: fintechPalette.slate[200],
    borderWarm: fintechPalette.gold[200],
    divider: fintechPalette.slate[200],
    input: '#FFFFFF',
    inputForeground: fintechPalette.slate[900],
    placeholder: fintechPalette.slate[400],
    destructive: '#EF4444',
    destructiveForeground: '#FFFFFF',
    success: '#10B981',
    warning: fintechPalette.gold[500],
    info: '#3B82F6',
    focusRing: fintechPalette.gold[500],
    shadow: fintechPalette.gold[600],
    overlay: 'rgba(15, 23, 42, 0.56)',
    gradientPrimary: fintechPalette.gradients.primary,
    gradientSecondary: fintechPalette.gradients.secondary,
    gradientTertiary: fintechPalette.gradients.tertiary,
    gradientDisabled: fintechPalette.gradients.disabled,
  },
  dark: {
    background: '#0B0F19',
    surface: fintechPalette.slate[900],
    surfaceElevated: fintechPalette.slate[800],
    surfaceWarm: '#1C1917',
    foreground: '#F8FAFC',
    mutedForeground: fintechPalette.slate[400],
    primary: fintechPalette.gold[400],
    primaryLight: '#3D2A10',
    primaryDark: fintechPalette.gold[300],
    primaryForeground: '#0F172A',
    secondary: fintechPalette.slate[300],
    secondaryLight: fintechPalette.slate[800],
    secondaryDark: fintechPalette.slate[500],
    secondaryForeground: fintechPalette.gold[400],
    tertiary: fintechPalette.rose[400],
    tertiaryLight: '#831843',
    tertiaryDark: fintechPalette.rose[600],
    tertiaryForeground: '#FFFFFF',
    border: fintechPalette.slate[700],
    borderWarm: '#5C3A16',
    divider: fintechPalette.slate[800],
    input: fintechPalette.slate[800],
    inputForeground: '#F8FAFC',
    placeholder: fintechPalette.slate[400],
    destructive: '#FF4444',
    destructiveForeground: '#FFFFFF',
    success: '#10B981',
    warning: fintechPalette.gold[400],
    info: '#3B82F6',
    focusRing: fintechPalette.gold[400],
    shadow: '#020617',
    overlay: 'rgba(2, 6, 23, 0.72)',
    gradientPrimary: fintechPalette.gradients.primary,
    gradientSecondary: fintechPalette.gradients.secondary,
    gradientTertiary: fintechPalette.gradients.tertiary,
    gradientDisabled: ['#475569', '#334155'],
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
