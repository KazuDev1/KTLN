import { useRouter } from 'expo-router';
import { CheckCircle2 } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import {
  AuthCard,
  AuthHeader,
  AuthPrimaryButton,
  AuthScaffold,
} from '@/features/auth/components/auth-ui';
import { useTheme } from '@/hooks/use-theme';
import { radii } from '@/theme/tokens';

export function RegisterSuccessScreen() {
  const router = useRouter();
  const theme = useTheme();

  return (
    <AuthScaffold>
      <AuthCard>
        <View style={[styles.icon, { backgroundColor: theme.input, borderColor: theme.success }]}>
          <CheckCircle2 color={theme.success} size={36} />
        </View>
        <AuthHeader
          subtitle="Số điện thoại đã được xác minh. Bạn có thể đăng nhập và bắt đầu sử dụng P2P Lending."
          title="Đăng ký thành công"
        />
        <AppText color="mutedForeground" style={styles.note} variant="caption">
          Bạn có thể hoàn tất eKYC sau khi đăng nhập để mở khóa các tính năng tài chính.
        </AppText>
        <AuthPrimaryButton onPress={() => router.replace('/login')}>
          Đến trang đăng nhập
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
    height: 68,
    justifyContent: 'center',
    width: 68,
  },
  note: { textAlign: 'center' },
});
