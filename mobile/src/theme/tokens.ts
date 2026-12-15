export type AppColorScheme = 'light' | 'dark';

export const modernBankingColors = {
  primary: '#1D4ED8',
  primaryPressed: '#1E40AF',
  primaryLight: '#EFF6FF',
  background: '#F5F6F8',
  surface: '#FFFFFF',
  surfaceSecondary: '#F3F4F6',
  textPrimary: '#111827',
  textSecondary: '#6B7280',
  textMuted: '#9CA3AF',
  border: '#E5E7EB',
  borderSubtle: '#F0F0F0',
  success: '#15803D',
  successBackground: '#F0FDF4',
  warning: '#B45309',
  warningBackground: '#FFFBEB',
  error: '#B91C1C',
  errorBackground: '#FEF2F2',
  disabled: '#E5E7EB',
  disabledText: '#9CA3AF',
  white: '#FFFFFF',
} as const;

const darkBankingColors = {
  background: '#0B0F19',
  surface: '#1F2937',
  surfaceSecondary: '#374151',
  surfaceElevated: '#1F2937',
  surfaceWarm: '#1F2937',
  foreground: '#F9FAFB',
  mutedForeground: '#9CA3AF',
  primary: '#60A5FA',
  primaryPressed: '#1E40AF',
  primaryButton: '#1D4ED8',
  primaryLight: '#1E3A8A',
  primaryDark: '#93C5FD',
  primaryForeground: '#FFFFFF',
  secondary: '#D1D5DB',
  secondaryLight: '#1F2937',
  secondaryDark: '#F3F4F6',
  secondaryForeground: '#60A5FA',
  tertiary: '#9CA3AF',
  tertiaryLight: '#1F2937',
  tertiaryDark: '#D1D5DB',
  tertiaryForeground: '#FFFFFF',
  border: '#374151',
  borderWarm: '#374151',
  divider: '#1F2937',
  input: '#1F2937',
  inputForeground: '#F9FAFB',
  placeholder: '#9CA3AF',
  destructive: '#F87171',
  destructiveForeground: '#FFFFFF',
  disabled: '#374151',
  disabledForeground: '#9CA3AF',
  success: '#4ADE80',
  warning: '#FBBF24',
  info: '#60A5FA',
  focusRing: '#60A5FA',
  shadow: '#000000',
  overlay: 'rgba(2, 6, 23, 0.72)',
  gradientPrimary: ['#1D4ED8', '#1D4ED8'] as [string, string],
  gradientSecondary: ['#1F2937', '#111827'] as [string, string],
  gradientTertiary: ['#6B7280', '#374151'] as [string, string],
  gradientDisabled: ['#374151', '#1F2937'] as [string, string],
} as const;

export type AppTheme = {
  background: string;
  surface: string;
  surfaceSecondary: string;
  surfaceElevated: string;
  surfaceWarm: string;
  foreground: string;
  mutedForeground: string;
  primary: string;
  primaryPressed: string;
  primaryButton: string;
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
  disabled: string;
  disabledForeground: string;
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
    background: modernBankingColors.background,
    surface: modernBankingColors.surface,
    surfaceSecondary: modernBankingColors.surfaceSecondary,
    surfaceElevated: modernBankingColors.surface,
    surfaceWarm: modernBankingColors.surfaceSecondary,
    foreground: modernBankingColors.textPrimary,
    mutedForeground: modernBankingColors.textSecondary,
    primary: modernBankingColors.primary,
    primaryPressed: modernBankingColors.primaryPressed,
    primaryButton: modernBankingColors.primary,
    primaryLight: modernBankingColors.primaryLight,
    primaryDark: modernBankingColors.primaryPressed,
    primaryForeground: modernBankingColors.white,
    secondary: modernBankingColors.textSecondary,
    secondaryLight: modernBankingColors.surfaceSecondary,
    secondaryDark: '#374151',
    secondaryForeground: modernBankingColors.primary,
    tertiary: modernBankingColors.textSecondary,
    tertiaryLight: modernBankingColors.surfaceSecondary,
    tertiaryDark: '#4B5563',
    tertiaryForeground: modernBankingColors.white,
    border: modernBankingColors.border,
    borderWarm: modernBankingColors.border,
    divider: modernBankingColors.borderSubtle,
    input: modernBankingColors.surface,
    inputForeground: modernBankingColors.textPrimary,
    placeholder: modernBankingColors.textMuted,
    destructive: modernBankingColors.error,
    destructiveForeground: modernBankingColors.white,
    disabled: modernBankingColors.disabled,
    disabledForeground: modernBankingColors.disabledText,
    success: modernBankingColors.success,
    warning: modernBankingColors.warning,
    info: modernBankingColors.primary,
    focusRing: modernBankingColors.primary,
    shadow: 'rgba(17, 24, 39, 0.12)',
    overlay: 'rgba(15, 23, 42, 0.56)',
    gradientPrimary: [modernBankingColors.primary, modernBankingColors.primary] as [string, string],
    gradientSecondary: [modernBankingColors.surfaceSecondary, modernBankingColors.surface] as [string, string],
    gradientTertiary: ['#6B7280', '#4B5563'] as [string, string],
    gradientDisabled: [modernBankingColors.disabled, modernBankingColors.border] as [string, string],
  },
  dark: { ...darkBankingColors },
};

export const radii = {
  sm: 8,
  md: 12,
  lg: 12,
  xl: 16,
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
  screenHorizontal: 12,
  componentGap: 8,
  cardGap: 8,
  cardPadding: 12,
  sectionGap: 12,
} as const;

export const layoutWidths = {
  modalCompact: 360,
  modalDefault: 420,
  form: 460,
  content: 560,
  tabBar: 600,
  sheet: 620,
  tabletContent: 720,
  expandedContent: 960,
} as const;

export const maxFormWidth = 440;

export const typography = {
  fontSize: {
    xs: 11,
    sm: 12,
    base: 14,
    lg: 15,
    xl: 16,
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
