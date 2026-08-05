import { Eye, EyeOff, LockKeyhole } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { AppInput, AppInputProps } from '@/components/ui/app-input';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { useI18n } from '@/i18n/i18n-provider';
import { useTheme } from '@/hooks/use-theme';

type PasswordInputProps = Omit<AppInputProps, 'leftAccessory' | 'rightAccessory' | 'secureTextEntry'>;

export function PasswordInput(props: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const theme = useTheme();
  const { t } = useI18n();
  const Icon = visible ? EyeOff : Eye;

  return (
    <AppInput
      autoComplete="password"
      leftAccessory={<LockKeyhole color={theme.mutedForeground} size={18} />}
      rightAccessory={
        <AnimatedPressable
          accessibilityLabel={visible ? t('auth.login.hidePassword') : t('auth.login.showPassword')}
          accessibilityRole="button"
          hitSlop={10}
          onPress={() => setVisible((value) => !value)}
          scaleTo={0.9}
          style={styles.iconButton}>
          <Icon color={theme.mutedForeground} size={20} />
        </AnimatedPressable>
      }
      secureTextEntry={!visible}
      textContentType="password"
      {...props}
    />
  );
}

const styles = StyleSheet.create({
  iconButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 44,
  },
});
