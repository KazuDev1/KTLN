import { ReactNode } from 'react';
import { ActivityIndicator, StyleProp, StyleSheet, TextStyle, type PressableProps, ViewStyle } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

type AppButtonProps = {
  children: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  hitSlop?: PressableProps['hitSlop'];
  style?: ViewStyle;
  containerStyle?: StyleProp<ViewStyle>;
  textStyle?: TextStyle;
};

export function AppButton({ children, onPress, disabled, loading, accessibilityLabel, hitSlop = 8, style, containerStyle, textStyle }: AppButtonProps) {
  const theme = useTheme();
  const isDisabled = disabled || loading;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={isDisabled}
      hitSlop={hitSlop}
      onPress={onPress}
      pressedOpacity={isDisabled ? 1 : 0.9}
      scaleTo={isDisabled ? 1 : 0.98}
      containerStyle={containerStyle}
      style={[
        styles.button,
        {
          backgroundColor: theme.primary,
          opacity: isDisabled ? 0.62 : 1,
        },
        style,
      ]}>
      {loading ? <ActivityIndicator color={theme.primaryForeground} /> : null}
      <AppText variant="bodyStrong" color="primaryForeground" style={[{ textAlign: 'center' }, textStyle]}>
        {children}
      </AppText>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: radii.md,
    elevation: 8,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: spacing.lg,
  },
});
