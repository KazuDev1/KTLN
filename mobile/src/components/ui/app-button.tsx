import { ReactNode, useState } from 'react';
import { ActivityIndicator, StyleProp, StyleSheet, TextStyle, type PressableProps, ViewStyle } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

type AppButtonProps = {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger';
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  hitSlop?: PressableProps['hitSlop'];
  style?: ViewStyle;
  containerStyle?: StyleProp<ViewStyle>;
  textStyle?: TextStyle;
};

export function AppButton({ children, variant = 'primary', onPress, disabled, loading, accessibilityLabel, hitSlop = 8, style, containerStyle, textStyle }: AppButtonProps) {
  const theme = useTheme();
  const [pressed, setPressed] = useState(false);
  const isDisabled = Boolean(disabled);
  const isBusy = isDisabled || Boolean(loading);
  const buttonTextColor = isDisabled
    ? theme.disabledForeground
    : variant === 'secondary'
      ? theme.primary
      : theme.primaryForeground;
  const backgroundColor = isDisabled
    ? theme.disabled
    : pressed
      ? variant === 'secondary'
        ? theme.primaryLight
        : variant === 'danger'
          ? theme.destructive
          : theme.primaryPressed
      : variant === 'secondary'
        ? theme.surface
        : variant === 'danger'
          ? theme.destructive
          : theme.primaryButton;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={isBusy}
      hitSlop={hitSlop}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      pressedOpacity={isBusy ? 1 : 0.9}
      scaleTo={isBusy ? 1 : 0.98}
      containerStyle={containerStyle}
      style={[
        styles.button,
        {
          backgroundColor,
          borderColor: isDisabled ? theme.disabled : theme.border,
          borderWidth: variant === 'secondary' ? 1 : 0,
        },
        style,
      ]}>
      {loading ? <ActivityIndicator color={buttonTextColor} /> : null}
      <AppText variant="bodyStrong" color="primaryForeground" style={[{ color: buttonTextColor, flexShrink: 1, textAlign: 'center' }, textStyle]}>
        {children}
      </AppText>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: radii.md,
    flexDirection: 'row',
    gap: spacing.componentGap,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: spacing.screenHorizontal,
    paddingVertical: 10,
  },
});
