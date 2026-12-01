import { ReactNode, useState } from 'react';
import { StyleSheet, TextInput, TextInputProps, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { useTheme } from '@/hooks/use-theme';
import { fontForWeight } from '@/theme/fonts';
import { useAppTheme } from '@/theme/theme-provider';
import { radii, spacing } from '@/theme/tokens';

export type AppInputProps = TextInputProps & {
  label: string;
  error?: string;
  leftAccessory?: ReactNode;
  rightAccessory?: ReactNode;
};

export function AppInput({ label, error, leftAccessory, rightAccessory, style, editable = true, ...props }: AppInputProps) {
  const theme = useTheme();
  const { activeFont } = useAppTheme();
  const override = StyleSheet.flatten(style);
  const font = activeFont && !override?.fontFamily
    ? { fontFamily: fontForWeight(activeFont, override?.fontWeight), fontWeight: 'normal' as const }
    : undefined;
  const [isFocused, setFocused] = useState(false);

  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <View
        style={[
          styles.inputShell,
          {
            backgroundColor: theme.input,
            borderColor: error ? theme.destructive : isFocused ? theme.focusRing : theme.border,
            opacity: editable ? 1 : 0.6,
          },
        ]}>
        {leftAccessory}
        <TextInput
          editable={editable}
          onBlur={(event) => {
            setFocused(false);
            props.onBlur?.(event);
          }}
          onFocus={(event) => {
            setFocused(true);
            props.onFocus?.(event);
          }}
          placeholderTextColor={theme.placeholder}
          selectionColor={theme.focusRing}
          style={[styles.input, { color: theme.inputForeground }, style, font]}
          {...props}
        />
        {rightAccessory}
      </View>
      <ErrorMessage message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: spacing.componentGap,
  },
  inputShell: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.componentGap,
    minHeight: 50,
    paddingHorizontal: spacing.screenHorizontal,
  },
  input: {
    flex: 1,
    fontSize: 14,
    fontWeight: '400',
    minHeight: 48,
    paddingVertical: 0,
  },
});
