import { Bell, CircleDollarSign, LockKeyhole, LogOut, MonitorCog, Moon, Settings, Sun, UserRound, WalletCards } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState, StatusBadge } from '@/components/finance/finance-ui';
import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatSignedVnd } from '@/features/finance/utils/formatters';
import { useAppTheme, type ThemeMode } from '@/theme/theme-provider';
import { radii, spacing } from '@/theme/tokens';

function UnsupportedFeature({ title, message }: { title: string; message: string }) {
  return <AppScreen title={title}><EmptyState message={message} title="Chức năng chưa khả dụng" /></AppScreen>;
}

export function WalletOverviewScreen() {
  return <UnsupportedFeature message="Hệ thống chưa có API ví và nạp/rút tiền. Không hiển thị số dư ước lượng." title="Ví của tôi" />;
}

export function TransactionsScreen() {
  const resource = useFinanceResource(useCallback(() => financeApi.payments(), []));
  return <AppScreen title="Giao dịch" subtitle="Các yêu cầu thanh toán được tải từ API.">{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : resource.data?.length ? resource.data.map((payment) => <InfoCard key={payment.id}><ListRow icon={CircleDollarSign} subtitle={new Date(payment.createdAt).toLocaleString('vi-VN')} title={payment.type} tone={payment.status === 'COMPLETED' ? 'success' : 'primary'} value={formatSignedVnd(-Number(payment.amount))} /><StatusBadge label={payment.status} tone={payment.status === 'COMPLETED' ? 'success' : 'warning'} /></InfoCard>) : <EmptyState message="Bạn chưa có giao dịch nào." title="Chưa có giao dịch" />}</AppScreen>;
}

export function NotificationsScreen() {
  const resource = useFinanceResource(useCallback(() => financeApi.notifications(), []));
  return <AppScreen title="Thông báo" subtitle="Thông báo được tải từ API.">{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : resource.data?.length ? resource.data.map((notification) => <InfoCard key={notification.id}><ListRow icon={Bell} subtitle={notification.body} title={notification.title} value={notification.readAt ? 'Đã đọc' : 'Mới'} /><AppText color="mutedForeground" variant="caption">{new Date(notification.createdAt).toLocaleString('vi-VN')}</AppText></InfoCard>) : <EmptyState message="Không có thông báo mới." title="Thông báo trống" />}</AppScreen>;
}

export function ProfileScreen() {
  const router = useRouter();
  const currentUser = useAuthStore((state) => state.currentUser);
  const clearSession = useAuthStore((state) => state.clearSession);
  async function logout() { await authService.logout(); clearSession(); router.replace('/login'); }
  return <AppScreen title="Hồ sơ"><InfoCard><ListRow icon={UserRound} subtitle={currentUser?.phoneNumber} title={currentUser?.fullName ?? 'Tài khoản'} value={currentUser?.status} /><ListRow icon={Settings} onPress={() => router.push('/settings')} subtitle="Quyền và trạng thái được đồng bộ khi đăng nhập" title="Cài đặt" /></InfoCard><AppButton onPress={() => void logout()}><LogOut size={18} /> Đăng xuất</AppButton></AppScreen>;
}

export function SettingsScreen() {
  const router = useRouter();
  return <AppScreen title="Cài đặt"><ThemeSelector /><InfoCard><ListRow icon={LockKeyhole} onPress={() => router.push('/settings/security')} title="Bảo mật" /><ListRow icon={WalletCards} onPress={() => router.push('/wallet')} title="Ví" /></InfoCard></AppScreen>;
}

const themeOptions: { label: string; mode: ThemeMode; Icon: typeof Sun }[] = [
  { label: 'Sáng', mode: 'light', Icon: Sun },
  { label: 'Tối', mode: 'dark', Icon: Moon },
  { label: 'Hệ thống', mode: 'system', Icon: MonitorCog },
];

function ThemeSelector() {
  const { mode, resolvedMode, setMode, theme } = useAppTheme();

  return (
    <InfoCard>
      <ListRow icon={resolvedMode === 'dark' ? Moon : Sun} subtitle="Chọn giao diện sáng, tối hoặc theo thiết bị" title="Giao diện" value={mode === 'system' ? 'Hệ thống' : mode === 'dark' ? 'Tối' : 'Sáng'} />
      <View accessibilityLabel="Chọn giao diện" accessibilityRole="radiogroup" style={styles.themeOptions}>
        {themeOptions.map(({ Icon, label, mode: optionMode }) => {
          const selected = mode === optionMode;
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              key={optionMode}
              onPress={() => setMode(optionMode)}
              style={({ pressed }) => [
                styles.themeOption,
                {
                  backgroundColor: selected ? theme.primaryLight : theme.input,
                  borderColor: selected ? theme.primary : theme.border,
                  opacity: pressed ? 0.82 : 1,
                },
              ]}>
              <Icon color={selected ? theme.primary : theme.mutedForeground} size={17} />
              <AppText color={selected ? 'primary' : 'mutedForeground'} variant="caption">{label}</AppText>
            </Pressable>
          );
        })}
      </View>
    </InfoCard>
  );
}

const styles = StyleSheet.create({
  themeOptions: { flexDirection: 'row', gap: spacing.xs },
  themeOption: { alignItems: 'center', borderRadius: radii.sm, borderWidth: 1, flex: 1, flexDirection: 'row', gap: spacing.xs, justifyContent: 'center', minHeight: 42, paddingHorizontal: spacing.xs },
});

export function SecurityScreen() { return <UnsupportedFeature message="Đổi mật khẩu sẽ được mở khi API hỗ trợ chức năng này." title="Bảo mật" />; }
export function SupportScreen() { return <UnsupportedFeature message="Kênh hỗ trợ chưa được kết nối với API." title="Hỗ trợ" />; }
export function BankAccountsScreen() { return <UnsupportedFeature message="Hệ thống chưa có API tài khoản ngân hàng." title="Tài khoản ngân hàng" />; }
export function LegalScreen({ title }: { title: string; kind: 'privacy' | 'terms' }) { return <AppScreen title={title}><AppText color="mutedForeground" variant="body">Nội dung pháp lý sẽ được cung cấp từ nguồn quản trị khi được cấu hình.</AppText></AppScreen>; }
export function LanguageScreen() { return <UnsupportedFeature message="Thiết lập ngôn ngữ chưa được kết nối với hồ sơ người dùng." title="Ngôn ngữ" />; }
export function ChangePasswordScreen() { return <UnsupportedFeature message="Đổi mật khẩu chưa sẵn sàng vì API tương ứng chưa được triển khai." title="Đổi mật khẩu" />; }
export function FaqScreen() { return <UnsupportedFeature message="Câu hỏi thường gặp chưa được kết nối với hệ thống nội dung." title="Câu hỏi thường gặp" />; }
export function ContactSupportScreen() { return <UnsupportedFeature message="Gửi yêu cầu hỗ trợ chưa sẵn sàng vì API tương ứng chưa được triển khai." title="Liên hệ hỗ trợ" />; }
