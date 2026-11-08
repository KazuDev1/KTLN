import { useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

export interface FormInputProps {
  label: string;
  value: string;
  onChangeText?: (text: string) => void;
  placeholder?: string;
  suffix?: string;
  trailing?: React.ReactNode;
  helperText?: string;
  editable?: boolean;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad';
}

export function FormInput({
  label,
  value,
  onChangeText,
  placeholder,
  suffix,
  trailing,
  helperText,
  editable = true,
  keyboardType = 'default',
}: FormInputProps) {
  const theme = useTheme();
  const [isFocused, setFocused] = useState(false);

  return (
    <View style={styles.container}>
      <AppText style={[styles.label, { color: theme.foreground }]}>{label}</AppText>
      <View style={[
        styles.inputWrapper,
        {
          backgroundColor: theme.input,
          borderColor: isFocused ? theme.focusRing : theme.border,
        },
      ]}>
        <TextInput
          editable={editable}
          keyboardType={keyboardType}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholderTextColor={theme.placeholder}
          selectionColor={theme.focusRing}
          style={[
            styles.input,
            { color: theme.inputForeground },
          ]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
        />
        {suffix ? <AppText style={[styles.suffix, { color: theme.mutedForeground }]}>{suffix}</AppText> : null}
        {trailing ? trailing : null}
      </View>
      {helperText ? <AppText color="mutedForeground" style={styles.helperText}>{helperText}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.componentGap },
  label: { fontSize: 14, fontWeight: '500', marginBottom: 0 },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: radii.md,
    minHeight: 50,
    paddingHorizontal: spacing.screenHorizontal,
  },
  input: { flex: 1, fontSize: 14, fontWeight: '400', minHeight: 48, paddingVertical: 0 },
  suffix: { fontSize: 14, fontWeight: '400', marginLeft: spacing.componentGap },
  helperText: { fontSize: 12, marginTop: 0 },
});
