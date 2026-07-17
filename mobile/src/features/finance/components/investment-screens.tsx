import { CheckCircle2, CircleDollarSign, FileText, TrendingUp, UserRound, WalletCards } from 'lucide-react-native';
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AmountActionForm } from '@/components/finance/action-forms';
import { AppScreen, InfoCard, ListRow, ProgressBar, RiskNotice, SectionHeader, StatusBadge } from '@/components/finance/finance-ui';
import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { mockInvestments, mockLoans, mockRepayments, mockWallet } from '@/features/finance/data/mock-finance';
import { fundingPercent, formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { spacing } from '@/theme/tokens';

export function InvestmentDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const investment = mockInvestments.find((item) => item.id === id) ?? mockInvestments[0];
  return <AppScreen backHref="/portfolio" title="Chi tiết đầu tư" subtitle={investment.id}><InfoCard><View style={styles.rowBetween}><View><AppText color="mutedForeground" variant="caption">Khoản đầu tư</AppText><AppText variant="display">{formatVnd(investment.amount)}</AppText></View><StatusBadge label={investment.status} tone="success"/></View><View style={styles.rowBetween}><AppText color="mutedForeground" variant="body">Lợi tức dự kiến</AppText><AppText color="success" variant="bodyStrong">+{formatVnd(investment.expectedReturn)}</AppText></View></InfoCard><SectionHeader title="Khoản vay liên quan"/><InfoCard><ListRow icon={UserRound} subtitle={`${investment.loanId} · Đã xác minh`} title={investment.borrowerName} value={`${investment.interestRate}%/năm`} onPress={() => router.push(`/loans/${investment.loanId}` as Href)}/><ListRow icon={CircleDollarSign} subtitle="Trả gốc và lãi hàng tháng" title="Kỳ thanh toán tiếp theo" value={investment.nextPayment}/></InfoCard><SectionHeader title="Lịch nhận tiền"/>{mockRepayments.slice(0, 2).map((repayment) => <ListRow icon={TrendingUp} key={repayment.id} subtitle={repayment.status} title={repayment.dueDate} value={formatVnd(repayment.interest)} />)}<SectionHeader title="Lịch sử giao dịch"/><InfoCard><ListRow icon={WalletCards} subtitle="08/07/2026 · Hoàn tất" title="Đầu tư ban đầu" value={`-${formatVnd(investment.amount)}`}/></InfoCard></AppScreen>;
}

export function InvestScreen() {
  const router = useRouter();
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const loan = mockLoans.find((item) => item.id === loanId) ?? mockLoans[0];
  return <AppScreen backHref={`/loans/${loan.id}` as Href} title="Đầu tư vào khoản vay" subtitle={`Số dư khả dụng: ${formatVnd(mockWallet.availableBalance)}`}><InfoCard><View style={styles.rowBetween}><View><AppText variant="bodyStrong">{loan.borrowerName}</AppText><AppText color="mutedForeground" variant="caption">{loan.purpose}</AppText></View><StatusBadge label={`${loan.interestRate}%/năm`} tone="success"/></View><ProgressBar value={fundingPercent(loan.fundedAmount, loan.amount)}/></InfoCard><AmountActionForm buttonLabel="Tiếp tục xác nhận" helper={`Lãi suất ${loan.interestRate}%/năm. Phí nền tảng chỉ được hiển thị trước khi xác nhận.`} label="Số tiền đầu tư" onSubmit={(amount) => router.push(`/investments/confirmation?loanId=${loan.id}&amount=${amount}` as Href)}/><RiskNotice/></AppScreen>;
}

export function InvestmentConfirmationScreen() {
  const router = useRouter();
  const { amount, loanId } = useLocalSearchParams<{ amount: string; loanId: string }>();
  const investmentAmount = Number(amount) || 5_000_000;
  const estimatedReturn = Math.round(investmentAmount * 0.145 * 1.5);
  return <AppScreen backHref={`/investments/invest?loanId=${loanId ?? mockLoans[0].id}`} title="Xác nhận đầu tư" subtitle="Kiểm tra giao dịch trước khi xác nhận"><InfoCard><ListRow icon={CircleDollarSign} title="Số tiền đầu tư" value={formatVnd(investmentAmount)}/><ListRow icon={TrendingUp} title="Lợi tức dự kiến" value={formatVnd(estimatedReturn)}/><ListRow icon={WalletCards} subtitle="Ví P2P Lending" title="Nguồn thanh toán" value={formatVnd(mockWallet.availableBalance)}/><ListRow icon={FileText} title="Phí nền tảng" value="0 ₫"/></InfoCard><RiskNotice/><AppButton onPress={() => router.replace(`/investments/success?amount=${investmentAmount}`)}>Xác nhận đầu tư</AppButton></AppScreen>;
}

export function InvestmentSuccessScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { amount } = useLocalSearchParams<{ amount: string }>();
  return <AppScreen title="Đầu tư thành công"><InfoCard style={styles.success}><CheckCircle2 color={theme.success} size={46}/><AppText variant="title">Giao dịch đã được xác nhận</AppText><AppText color="mutedForeground" style={styles.center} variant="body">Mã xác nhận INV-2026-3321. Khoản {formatVnd(Number(amount) || 5_000_000)} đã được phân bổ vào danh mục của bạn.</AppText><StatusBadge label="Đang hoạt động" tone="success"/></InfoCard><AppButton onPress={() => router.replace('/portfolio')}>Xem danh mục</AppButton><AppButton onPress={() => router.replace('/marketplace')}>Quay lại khám phá</AppButton></AppScreen>;
}

const styles = StyleSheet.create({ rowBetween: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between' }, success: { alignItems: 'center' }, center: { textAlign: 'center' } });
