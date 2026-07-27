import { Bell, Building2, CircleDollarSign, CreditCard, FileQuestion, Globe2, Landmark, LockKeyhole, Mail, Phone, ShieldCheck, SlidersHorizontal, UserRound, WalletCards } from 'lucide-react-native';
import { Href, useRouter } from 'expo-router';
import { StyleSheet, Switch, View } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, InfoCard, ListRow, SectionHeader, StatusBadge } from '@/components/finance/finance-ui';
import { mockBankAccounts, mockNotifications, mockTransactions, mockWallet } from '@/features/finance/data/mock-finance';
import { formatSignedVnd, formatVnd } from '@/features/finance/utils/formatters';
import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { getEkycRoute } from '@/features/ekyc/utils/ekyc-route';
import { useTheme } from '@/hooks/use-theme';
import { spacing } from '@/theme/tokens';

export function WalletOverviewScreen() {
  const router = useRouter();
  return <AppScreen title="Ví của tôi" subtitle="Quản lý số dư và tài khoản ngân hàng"><InfoCard><AppText color="mutedForeground" variant="caption">Số dư khả dụng</AppText><AppText variant="display">{formatVnd(mockWallet.availableBalance)}</AppText><View style={styles.walletStats}><View><AppText color="mutedForeground" variant="caption">Đang xử lý</AppText><AppText variant="bodyStrong">{formatVnd(mockWallet.pendingBalance)}</AppText></View><View><AppText color="mutedForeground" variant="caption">Đã nạp</AppText><AppText variant="bodyStrong">{formatVnd(mockWallet.totalDeposited)}</AppText></View></View></InfoCard><View style={styles.actions}><AppButton onPress={() => router.push('/wallet/deposit')}>Nạp tiền</AppButton><AppButton onPress={() => router.push('/wallet/withdraw')}>Rút tiền</AppButton></View><SectionHeader actionLabel="Quản lý" onAction={() => router.push('/wallet/bank-accounts')} title="Tài khoản liên kết"/>{mockBankAccounts.slice(0, 1).map((account) => <ListRow icon={Building2} key={account.id} subtitle={account.accountHolder} title={`${account.bankName} · ${account.accountNumber}`} value="Mặc định" onPress={() => router.push('/wallet/bank-accounts')} />)}<SectionHeader actionLabel="Xem tất cả" onAction={() => router.push('/transactions')} title="Hoạt động gần đây"/>{mockTransactions.slice(0, 3).map((transaction) => <ListRow icon={transaction.amount > 0 ? CircleDollarSign : CreditCard} key={transaction.id} subtitle={`${transaction.date} · ${transaction.description}`} title={transaction.title} tone={transaction.amount > 0 ? 'success' : 'primary'} value={formatSignedVnd(transaction.amount)} />)}</AppScreen>;
}

export function TransactionsScreen() {
  return <AppScreen title="Giao dịch" subtitle="Lịch sử nạp, rút, đầu tư và thanh toán"><InfoCard><View style={styles.filters}><StatusBadge label="Tất cả" tone="primary"/><StatusBadge label="Tháng này"/><StatusBadge label="Hoàn tất" tone="success"/></View></InfoCard>{mockTransactions.map((transaction) => <InfoCard key={transaction.id}><ListRow icon={transaction.amount >= 0 ? CircleDollarSign : WalletCards} subtitle={`${transaction.date} · ${transaction.description}`} title={transaction.title} tone={transaction.amount >= 0 ? 'success' : 'primary'} value={formatSignedVnd(transaction.amount)} /><View style={styles.rowBetween}><StatusBadge label={transaction.status === 'completed' ? 'Hoàn tất' : 'Đang xử lý'} tone={transaction.status === 'completed' ? 'success' : 'warning'} /><AppText color="mutedForeground" variant="caption">{transaction.id}</AppText></View></InfoCard>)}</AppScreen>;
}

export function NotificationsScreen() {
  return <AppScreen right={<AppText color="primary" variant="link">Đọc tất cả</AppText>} title="Thông báo" subtitle="Cập nhật về tài khoản và các khoản đầu tư">{mockNotifications.map((notification) => <InfoCard key={notification.id} style={!notification.read ? styles.unread : undefined}><View style={styles.rowBetween}><View style={styles.grow}><AppText variant="bodyStrong">{notification.title}</AppText><AppText color="mutedForeground" variant="body">{notification.message}</AppText></View>{!notification.read ? <View style={styles.dot} /> : null}</View><AppText color="mutedForeground" variant="caption">{notification.date}</AppText></InfoCard>)}</AppScreen>;
}

export function ProfileScreen() {
  const router = useRouter();
  const clearSession = useAuthStore((state) => state.clearSession);
  const currentUser = useAuthStore((state) => state.currentUser);
  const ekycProfile = useEkycStore((state) => state.profile);
  const theme = useTheme();
  const ekycStatus = ekycProfile?.status ?? currentUser?.ekycStatus ?? 'not_started';
  const verification = getVerificationStatus(ekycStatus);
  const verificationCard = <InfoCard><View style={styles.rowBetween}><View style={styles.grow}><AppText variant="bodyStrong">Trạng thái xác minh</AppText><AppText color="mutedForeground" variant="caption">{verification.description}</AppText></View><StatusBadge label={verification.label} tone={verification.tone}/></View>{ekycStatus !== 'approved' ? <AppButton onPress={() => router.push(getEkycRoute(ekycProfile))}>{verification.action}</AppButton> : null}</InfoCard>;
  async function logout() { await authService.logout(); clearSession(); router.replace('/login'); }
  return <AppScreen title="Hồ sơ cá nhân" subtitle="Thông tin và thiết lập tài khoản"><InfoCard><View style={styles.profileHead}><View style={[styles.avatar, { backgroundColor: theme.primary }]}><UserRound color={theme.primaryForeground} size={30}/></View><View style={styles.grow}><AppText variant="title">{currentUser?.fullName ?? 'Nguyễn Minh Khang'}</AppText><AppText color="mutedForeground" variant="caption">{currentUser?.phoneNumber ?? '039 961 4016'}</AppText><StatusBadge label={verification.label} tone={verification.tone}/></View></View></InfoCard>{verificationCard}<SectionHeader title="Tài khoản"/><InfoCard><ListRow icon={UserRound} subtitle="Cập nhật tên, email và địa chỉ" title="Thông tin cá nhân" onPress={() => router.push('/settings' as Href)} /><ListRow icon={Building2} subtitle="2 tài khoản đã liên kết" title="Tài khoản ngân hàng" onPress={() => router.push('/wallet/bank-accounts')} /><ListRow icon={ShieldCheck} subtitle="Xem và tiếp tục quy trình xác minh" title="Trạng thái xác minh" onPress={() => router.push(getEkycRoute(ekycProfile))} /></InfoCard><SectionHeader title="Tùy chọn"/><InfoCard><ListRow icon={LockKeyhole} title="Bảo mật" onPress={() => router.push('/settings/security')} /><ListRow icon={FileQuestion} title="Hỗ trợ" onPress={() => router.push('/support' as Href)} /><ListRow icon={SlidersHorizontal} title="Cài đặt" onPress={() => router.push('/settings' as Href)} /></InfoCard><AppButton onPress={logout}>Đăng xuất</AppButton></AppScreen>;
}

function getVerificationStatus(status: 'not_started' | 'in_progress' | 'submitted' | 'pending' | 'approved' | 'rejected' | 'expired') {
  if (status === 'approved') return { action: '', description: 'Danh tính của bạn đã được xác minh.', label: 'Đã xác minh', tone: 'success' as const };
  if (status === 'rejected') return { action: 'Xác minh lại', description: 'Hồ sơ cần được bổ sung hoặc chụp lại.', label: 'Bị từ chối', tone: 'danger' as const };
  if (status === 'expired') return { action: 'Xác minh lại', description: 'Thông tin xác minh đã hết hiệu lực.', label: 'Đã hết hạn', tone: 'warning' as const };
  if (status === 'pending' || status === 'submitted') return { action: 'Xem trạng thái', description: 'Hồ sơ của bạn đang được xem xét.', label: 'Đang chờ duyệt', tone: 'warning' as const };
  if (status === 'in_progress') return { action: 'Tiếp tục xác minh', description: 'Bạn có thể hoàn tất quy trình eKYC bất cứ lúc nào.', label: 'Đang xác minh', tone: 'primary' as const };
  return { action: 'Xác minh ngay', description: 'Hoàn tất eKYC để mở khóa các tính năng tài chính.', label: 'Chưa bắt đầu', tone: 'neutral' as const };
}

export function SettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  return <AppScreen title="Cài đặt" subtitle="Tùy chỉnh trải nghiệm và bảo mật"><InfoCard><ListRow icon={LockKeyhole} subtitle="Mật khẩu, thiết bị và sinh trắc học" title="Bảo mật" onPress={() => router.push('/settings/security')} /><ListRow icon={Bell} subtitle="Nhắc lịch thanh toán và cập nhật" title="Thông báo" onPress={() => router.push('/notifications' as Href)} /><ListRow icon={Globe2} subtitle="Tiếng Việt" title="Ngôn ngữ" onPress={() => router.push('/settings/language')} /></InfoCard><SectionHeader title="Pháp lý"/><InfoCard><ListRow icon={ShieldCheck} title="Quyền riêng tư" onPress={() => router.push('/settings/privacy')} /><ListRow icon={FileQuestion} title="Điều khoản sử dụng" onPress={() => router.push('/settings/terms')} /></InfoCard><View style={styles.preference}><View style={styles.grow}><AppText variant="bodyStrong">Nhận thông báo thanh toán</AppText><AppText color="mutedForeground" variant="caption">Luôn nhận nhắc nhở cho kỳ đến hạn</AppText></View><Switch trackColor={{ false: theme.border, true: theme.primary }} value /></View></AppScreen>;
}

export function SecurityScreen() {
  const router = useRouter();
  const theme = useTheme();
  return <AppScreen backHref={'/settings' as Href} title="Bảo mật"><InfoCard><ListRow icon={LockKeyhole} subtitle="Đổi mật khẩu đăng nhập" title="Mật khẩu" onPress={() => router.push('/settings/change-password')} /><View style={styles.preference}><View style={styles.grow}><AppText variant="bodyStrong">Đăng nhập sinh trắc học</AppText><AppText color="mutedForeground" variant="caption">Sử dụng vân tay hoặc nhận diện khuôn mặt</AppText></View><Switch trackColor={{ false: theme.border, true: theme.primary }} value={false} /></View><ListRow icon={ShieldCheck} subtitle="Không có phiên đăng nhập bất thường" title="Thiết bị đăng nhập" /></InfoCard></AppScreen>;
}

export function SupportScreen() {
  const router = useRouter();
  return <AppScreen title="Trung tâm hỗ trợ" subtitle="Chúng tôi sẵn sàng hỗ trợ bạn"><InfoCard><ListRow icon={FileQuestion} subtitle="Câu hỏi thường gặp về vay, đầu tư và ví" title="Câu hỏi thường gặp" onPress={() => router.push('/support/faq')} /><ListRow icon={Phone} subtitle="1900 0000 · 08:30 - 17:30" title="Hotline hỗ trợ" /><ListRow icon={Mail} subtitle="support@p2plending.vn" title="Gửi email" onPress={() => router.push('/support/contact')} /></InfoCard><EmptyState actionLabel="Tạo yêu cầu hỗ trợ" message="Chưa có yêu cầu nào đang mở. Mô tả vấn đề để đội ngũ hỗ trợ phản hồi." onAction={() => router.push('/support/contact')} title="Bạn cần thêm trợ giúp?"/></AppScreen>;
}

export function BankAccountsScreen() {
  const router = useRouter();
  return <AppScreen right={<AppText color="primary" onPress={() => router.push('/wallet/add-bank-account')} variant="link">Thêm mới</AppText>} title="Tài khoản ngân hàng">{mockBankAccounts.map((account) => <InfoCard key={account.id}><ListRow icon={Landmark} subtitle={account.accountHolder} title={`${account.bankName} · ${account.accountNumber}`} value={account.isDefault ? 'Mặc định' : undefined} /><View style={styles.rowBetween}><StatusBadge label={account.isDefault ? 'Tài khoản mặc định' : 'Đã liên kết'} tone={account.isDefault ? 'success' : 'neutral'} /><AppText color="primary" variant="link">{account.isDefault ? 'Đang sử dụng' : 'Đặt mặc định'}</AppText></View></InfoCard>)}<AppButton onPress={() => router.push('/wallet/add-bank-account')}>Thêm tài khoản ngân hàng</AppButton></AppScreen>;
}

export function LegalScreen({ title, kind }: { title: string; kind: 'privacy' | 'terms' }) {
  const headings = kind === 'privacy' ? ['Thông tin chúng tôi xử lý', 'Cách bảo vệ dữ liệu', 'Quyền của bạn'] : ['Phạm vi dịch vụ', 'Trách nhiệm người dùng', 'Công bố rủi ro'];
  return <AppScreen backHref={'/settings' as Href} title={title} subtitle="Cập nhật ngày 16/07/2026">{headings.map((heading) => <InfoCard key={heading}><AppText variant="bodyStrong">{heading}</AppText><AppText color="mutedForeground" variant="body">P2P Lending chỉ sử dụng thông tin cần thiết để cung cấp dịch vụ, xác minh danh tính, phòng chống gian lận và tuân thủ quy định áp dụng. Vui lòng đọc kỹ trước khi tiếp tục sử dụng nền tảng.</AppText></InfoCard>)}</AppScreen>;
}

export function LanguageScreen() {
  const router = useRouter();
  return <AppScreen backHref={'/settings' as Href} title="Ngôn ngữ"><InfoCard><ListRow icon={Globe2} subtitle="Ngôn ngữ hiển thị và thông báo" title="Tiếng Việt" value="Đang dùng"/><ListRow icon={Globe2} subtitle="Display language and notifications" title="English" value="Chọn"/></InfoCard><AppButton onPress={() => router.replace('/settings' as Href)}>Lưu lựa chọn</AppButton></AppScreen>;
}

export function ChangePasswordScreen() {
  const router = useRouter();
  return <AppScreen backHref="/settings/security" title="Đổi mật khẩu"><InfoCard><AppInput label="Mật khẩu hiện tại" placeholder="Nhập mật khẩu hiện tại" secureTextEntry/><AppInput label="Mật khẩu mới" placeholder="Tối thiểu 8 ký tự" secureTextEntry/><AppInput label="Xác nhận mật khẩu mới" placeholder="Nhập lại mật khẩu mới" secureTextEntry/></InfoCard><AppButton onPress={() => router.replace('/settings/security')}>Cập nhật mật khẩu</AppButton></AppScreen>;
}

export function FaqScreen() {
  return <AppScreen backHref={'/support' as Href} title="Câu hỏi thường gặp">{['Làm thế nào để đầu tư?', 'Khi nào tiền nạp được ghi nhận?', 'Lợi tức được tính như thế nào?', 'Tôi có thể tất toán khoản vay sớm không?'].map((item) => <InfoCard key={item}><AppText variant="bodyStrong">{item}</AppText><AppText color="mutedForeground" variant="body">Thông tin chi tiết được hiển thị rõ tại từng luồng giao dịch. Nếu bạn cần hỗ trợ thêm, hãy gửi yêu cầu cho đội ngũ hỗ trợ.</AppText></InfoCard>)}</AppScreen>;
}

export function ContactSupportScreen() {
  const router = useRouter();
  return <AppScreen backHref={'/support' as Href} title="Liên hệ hỗ trợ" subtitle="Chúng tôi phản hồi trong giờ làm việc"><InfoCard><AppInput label="Tiêu đề" placeholder="Ví dụ: Cần hỗ trợ giao dịch"/><AppInput label="Nội dung" multiline numberOfLines={5} placeholder="Mô tả vấn đề của bạn" style={styles.message}/></InfoCard><AppButton onPress={() => router.replace('/support' as Href)}>Gửi yêu cầu hỗ trợ</AppButton></AppScreen>;
}

const styles = StyleSheet.create({
  walletStats: { flexDirection: 'row', gap: spacing.xxl }, actions: { flexDirection: 'row', gap: spacing.sm }, filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }, rowBetween: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between' }, grow: { flex: 1, gap: spacing.xxs }, unread: { borderLeftWidth: 3 }, dot: { backgroundColor: '#63B3FF', borderRadius: 5, height: 10, width: 10 }, profileHead: { alignItems: 'center', flexDirection: 'row', gap: spacing.md }, avatar: { alignItems: 'center', borderRadius: 32, height: 64, justifyContent: 'center', width: 64 }, preference: { alignItems: 'center', flexDirection: 'row', gap: spacing.md, minHeight: 60 }, message: { minHeight: 112, paddingVertical: spacing.sm, textAlignVertical: 'top' },
});
