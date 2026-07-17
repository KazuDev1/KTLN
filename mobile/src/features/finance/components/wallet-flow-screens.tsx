import { Building2, CheckCircle2, Landmark, WalletCards } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AmountActionForm } from '@/components/finance/action-forms';
import { AppScreen, InfoCard, ListRow } from '@/components/finance/finance-ui';
import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { useToast } from '@/components/ui/toast';
import { mockBankAccounts, mockWallet } from '@/features/finance/data/mock-finance';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { spacing } from '@/theme/tokens';

export function DepositScreen() {
  const router = useRouter();
  return <AppScreen backHref="/wallet" title="Nạp tiền" subtitle={`Số dư hiện tại: ${formatVnd(mockWallet.availableBalance)}`}><InfoCard><ListRow icon={Landmark} subtitle="Chuyển khoản nhanh 24/7" title="Vietcombank" value="Đang chọn"/><AppText color="mutedForeground" variant="caption">Sau khi xác nhận, màn hình sẽ hiển thị nội dung chuyển khoản và mã tham chiếu riêng.</AppText></InfoCard><AmountActionForm buttonLabel="Tạo yêu cầu nạp tiền" helper="Không thu phí nạp tiền. Số dư sẽ được cập nhật sau khi nhận được giao dịch ngân hàng." onSubmit={() => router.push('/wallet')} /></AppScreen>;
}

export function WithdrawScreen() {
  const router = useRouter();
  const toast = useToast();
  return <AppScreen backHref="/wallet" title="Rút tiền" subtitle={`Có thể rút tối đa ${formatVnd(mockWallet.availableBalance)}`}><InfoCard>{mockBankAccounts.map((account) => <ListRow icon={Building2} key={account.id} subtitle={account.accountHolder} title={`${account.bankName} · ${account.accountNumber}`} value={account.isDefault ? 'Mặc định' : undefined}/>)}</InfoCard><AmountActionForm buttonLabel="Xác nhận rút tiền" helper="Phí rút tiền: 0 ₫. Tiền dự kiến về tài khoản trong 5 - 15 phút." onSubmit={() => { toast.showSuccess({ message: 'Yêu cầu rút tiền đã được tạo.' }); router.replace('/wallet'); }} /></AppScreen>;
}

export function AddBankAccountScreen() {
  const router = useRouter();
  const theme = useTheme();
  return <AppScreen backHref="/wallet/bank-accounts" title="Thêm tài khoản ngân hàng"><InfoCard style={styles.form}><ListRow icon={Landmark} subtitle="Chọn ngân hàng nhận tiền" title="Ngân hàng" value="Vietcombank"/><ListRow icon={WalletCards} subtitle="Số tài khoản" title="0123 456 789"/><ListRow icon={Building2} subtitle="Tên chủ tài khoản sẽ được kiểm tra trước khi liên kết" title="NGUYEN MINH KHANG"/></InfoCard><InfoCard><View style={styles.complete}><CheckCircle2 color={theme.success} size={21}/><AppText color="mutedForeground" style={styles.grow} variant="caption">Tài khoản chỉ được dùng cho giao dịch của chính chủ sau khi xác minh thành công.</AppText></View></InfoCard><AppButton onPress={() => router.replace('/wallet/bank-accounts')}>Liên kết tài khoản</AppButton></AppScreen>;
}

const styles = StyleSheet.create({ form: { gap: spacing.xs }, complete: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm }, grow: { flex: 1 } });
