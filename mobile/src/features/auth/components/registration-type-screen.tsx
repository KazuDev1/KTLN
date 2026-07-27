import { useRouter } from 'expo-router';
import { ArrowRight, HandCoins, TrendingUp } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import {
  AuthCard,
  AuthHeader,
  AuthScaffold,
} from '@/features/auth/components/auth-ui';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

export function RegistrationTypeScreen() {
  const router = useRouter();
  const theme = useTheme();

  return (
    <AuthScaffold footer={false}>
      <AuthCard>
        <AuthHeader
          align="left"
          subtitle="Chọn mục tiêu của bạn để bắt đầu đúng quy trình."
          title="Tạo tài khoản"
        />
        <View style={styles.options}>
          <RoleOption
            icon={<HandCoins color={theme.primary} size={25} />}
            onPress={() => router.push('/register/borrower')}
            subtitle="Đăng ký hồ sơ và gửi yêu cầu vay vốn."
            title="Tôi muốn vay"
          />
          <RoleOption
            icon={<TrendingUp color={theme.primary} size={25} />}
            onPress={() => router.push('/register/investor')}
            subtitle="Xác minh tài khoản và xây dựng danh mục đầu tư."
            title="Trở thành nhà đầu tư"
          />
        </View>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.replace('/login')}
          style={styles.loginLink}>
          <AppText color="mutedForeground" variant="caption">
            Đã có tài khoản?{' '}
            <AppText color="primary" variant="link">Đăng nhập</AppText>
          </AppText>
        </Pressable>
      </AuthCard>
    </AuthScaffold>
  );
}

function RoleOption({
  icon,
  onPress,
  subtitle,
  title,
}: {
  icon: React.ReactNode;
  onPress: () => void;
  subtitle: string;
  title: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        {
          backgroundColor: theme.input,
          borderColor: pressed ? theme.primary : theme.border,
          opacity: pressed ? 0.86 : 1,
        },
      ]}>
      <View style={[styles.icon, { backgroundColor: theme.surfaceElevated }]}>
        {icon}
      </View>
      <View style={styles.copy}>
        <AppText variant="bodyStrong">{title}</AppText>
        <AppText color="mutedForeground" variant="caption">{subtitle}</AppText>
      </View>
      <ArrowRight color={theme.mutedForeground} size={20} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  copy: { flex: 1, gap: 3 },
  icon: {
    alignItems: 'center',
    borderRadius: radii.md,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  loginLink: { alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  option: {
    alignItems: 'center',
    borderRadius: radii.lg,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: 82,
    padding: spacing.md,
  },
  options: { gap: spacing.sm },
});
