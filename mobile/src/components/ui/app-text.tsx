import { createContext, memo, ReactNode, useContext } from 'react';
import { Platform, StyleSheet, Text, TextProps, type TextStyle } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fontForWeight } from '@/theme/fonts';
import { useAppTheme } from '@/theme/theme-provider';

type AppTextVariant = 'display' | 'title' | 'body' | 'bodyStrong' | 'caption' | 'label' | 'link';

const InheritedWeight = createContext<TextStyle['fontWeight'] | undefined>(undefined);

type AppTextProps = TextProps & {
  children: ReactNode;
  variant?: AppTextVariant;
  color?: ThemeColor;
};

export const AppText = memo(function AppText({ children, variant, color = 'foreground', style, textBreakStrategy, maxFontSizeMultiplier, ...props }: AppTextProps) {
  const theme = useTheme();
  const { activeFont } = useAppTheme();
  const inheritedWeight = useContext(InheritedWeight);
  const override = StyleSheet.flatten(style);
  const resolvedVariant = variant ?? 'body';
  const baseStyle = styles[resolvedVariant];
  const resolvedWeight = override?.fontWeight ?? (variant !== undefined ? baseStyle.fontWeight : (inheritedWeight ?? baseStyle.fontWeight));
  const resolvedFontSize = override?.fontSize ?? baseStyle.fontSize;
  const minSafeLineHeight = typeof resolvedFontSize === 'number' ? Math.ceil(resolvedFontSize * 1.35) : undefined;
  const needsLineHeightFix =
    !override?.lineHeight &&
    minSafeLineHeight !== undefined &&
    (!baseStyle.lineHeight ||
      (override?.fontSize !== undefined && baseStyle.fontSize !== undefined && override.fontSize > baseStyle.fontSize) ||
      override?.includeFontPadding === false) &&
    minSafeLineHeight > (baseStyle.lineHeight ?? 0);
  const lineHeightGuard = needsLineHeightFix ? { lineHeight: minSafeLineHeight } : undefined;
  const font = activeFont && !override?.fontFamily
    ? { fontFamily: fontForWeight(activeFont, resolvedWeight), fontWeight: 'normal' as const }
    : Platform.OS === 'android' && !override?.fontFamily && resolvedWeight === '500'
      ? { fontFamily: 'sans-serif-medium', fontWeight: 'normal' as const }
      : undefined;

  return (
    <InheritedWeight.Provider value={resolvedWeight}>
      <Text
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        style={[{ color: theme[color] }, !font ? styles.base : undefined, baseStyle, style, lineHeightGuard, font]}
        textBreakStrategy={textBreakStrategy}
        {...props}
      >
        {children}
      </Text>
    </InheritedWeight.Provider>
  );
});

const styles = StyleSheet.create({
  base: {
    fontFamily: Fonts.sans,
  },
  display: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: 0,
  },
  title: {
    fontSize: 20,
    lineHeight: 27,
    fontWeight: '600',
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '400',
  },
  bodyStrong: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
  },
  caption: {
    fontSize: 13,
    lineHeight: 18,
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
