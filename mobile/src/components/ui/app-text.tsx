import { memo, ReactNode } from 'react';
import { StyleSheet, Text, TextProps } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type AppTextVariant = 'display' | 'title' | 'body' | 'bodyStrong' | 'caption' | 'label' | 'link';

type AppTextProps = TextProps & {
  children: ReactNode;
  variant?: AppTextVariant;
  color?: ThemeColor;
};

export const AppText = memo(function AppText({ children, variant = 'body', color = 'foreground', style, ...props }: AppTextProps) {
  const theme = useTheme();

  return (
    <Text style={[{ color: theme[color] }, styles.base, styles[variant], style]} {...props}>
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
    fontWeight: '700',
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
  },
  bodyStrong: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
  },
  caption: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  link: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
});
