import { useRouter } from 'expo-router';
import { KeyRound } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import {
  AuthCard,
  AuthHeader,
  AuthPrimaryButton,
  AuthScaffold,
} from '@/features/auth/components/auth-ui';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

export function PasswordResetUnavailableScreen() {
  const router = useRouter();
  const theme = useTheme();

  return (
    <AuthScaffold>
      <AuthCard>
        <View style={[styles.icon, { backgroundColor: theme.input, borderColor: theme.border }]}>
          <KeyRound color={theme.primary} size={28} />
        </View>
        <AuthHeader
          subtitle="Tính năng khôi phục mật khẩu đang được hoàn thiện. Vui lòng liên hệ bộ phận hỗ trợ để được xác minh tài khoản."
          title="Quên mật khẩu"
        />
        <AppText color="mutedForeground" style={styles.note} variant="caption">
          Tài khoản và dữ liệu của bạn vẫn được bảo vệ an toàn.
        </AppText>
        <AuthPrimaryButton onPress={() => router.replace('/login')}>
          Quay lại đăng nhập
        </AuthPrimaryButton>
      </AuthCard>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  icon: {
    alignItems: 'center',
    alignSelf: 'center',
    borderRadius: radii.lg,
    borderWidth: 1,
    height: 62,
    justifyContent: 'center',
    width: 62,
  },
  note: { marginTop: -spacing.xs, textAlign: 'center' },
});
