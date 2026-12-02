import { memo, ReactNode } from 'react';
import { Platform, StyleSheet, Text, TextProps } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fontForWeight } from '@/theme/fonts';
import { useAppTheme } from '@/theme/theme-provider';

type AppTextVariant = 'display' | 'title' | 'body' | 'bodyStrong' | 'caption' | 'label' | 'link';

type AppTextProps = TextProps & {
  children: ReactNode;
  variant?: AppTextVariant;
  color?: ThemeColor;
};

export const AppText = memo(function AppText({ children, variant = 'body', color = 'foreground', style, textBreakStrategy, ...props }: AppTextProps) {
  const theme = useTheme();
  const { activeFont } = useAppTheme();
  const override = StyleSheet.flatten(style);
  const font = activeFont && !override?.fontFamily
    ? { fontFamily: fontForWeight(activeFont, override?.fontWeight ?? styles[variant].fontWeight), fontWeight: 'normal' as const }
    : undefined;

  return (
    <Text
      style={[{ color: theme[color] }, !font ? styles.base : undefined, styles[variant], style, font]}
      textBreakStrategy={textBreakStrategy ?? (Platform.OS === 'android' ? 'simple' : undefined)}
      {...props}
    >
      {children}
    </Text>
  );
});

const styles = StyleSheet.create({
  base: {
    fontFamily: Fonts.sans,
  },
  display: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '700',
    letterSpacing: 0,
  },
  title: {
    fontSize: 22,
    lineHeight: 30,
    fontWeight: '600',
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
  },
  bodyStrong: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
  },
  caption: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  label: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  link: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
});
