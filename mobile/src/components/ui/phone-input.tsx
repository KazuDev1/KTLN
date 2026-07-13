import { Phone } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { AppInput, AppInputProps } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { useI18n } from '@/i18n/i18n-provider';
import { useTheme } from '@/hooks/use-theme';
import { sanitizePhoneInput } from '@/features/auth/utils/normalize-phone-number';

type PhoneInputProps = Omit<AppInputProps, 'leftAccessory' | 'keyboardType' | 'textContentType'>;

export function PhoneInput({ onChangeText, ...props }: PhoneInputProps) {
  const theme = useTheme();
  const { t } = useI18n();

  return (
    <AppInput
      autoComplete="tel"
      inputMode="tel"
      keyboardType="number-pad"
      leftAccessory={
        <View style={styles.country}>
          <Phone color={theme.mutedForeground} size={18} />
          <AppText variant="bodyStrong">+84</AppText>
        </View>
      }
      onChangeText={(value) => onChangeText?.(sanitizePhoneInput(value))}
      textContentType="telephoneNumber"
      accessibilityHint={t('auth.login.vietnamCode')}
      {...props}
    />
  );
}

const styles = StyleSheet.create({
  country: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    minHeight: 44,
  },
});
