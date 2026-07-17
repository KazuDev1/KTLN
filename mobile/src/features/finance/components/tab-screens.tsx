import { Bell, BriefcaseBusiness, CalendarClock, CircleDollarSign, HandCoins, Landmark, Search, TrendingUp, WalletCards } from 'lucide-react-native';
import { Href, useRouter } from 'expo-router';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, InfoCard, ListRow, ProgressBar, RiskNotice, SectionHeader, StatCard, StatusBadge } from '@/components/finance/finance-ui';
import { mockInvestments, mockLoans, mockTransactions, mockWallet } from '@/features/finance/data/mock-finance';
import { fundingPercent, formatSignedVnd, formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { spacing } from '@/theme/tokens';

const LoanPreview = memo(function LoanPreview({ loan }: { loan: (typeof mockLoans)[number] }) {
  const router = useRouter();
  const percent = fundingPercent(loan.fundedAmount, loan.amount);
  const tone = loan.riskLevel === 'Thấp' ? 'success' : loan.riskLevel === 'Trung bình' ? 'warning' : 'danger';
  return <InfoCard><View style={styles.rowBetween}><View style={styles.grow}><AppText variant="bodyStrong">{loan.purpose}</AppText><AppText color="mutedForeground" variant="caption">{loan.borrowerName} · {loan.durationMonths} tháng</AppText></View><StatusBadge label={loan.riskLevel} tone={tone} /></View><View style={styles.rowBetween}><AppText variant="title">{formatVnd(loan.amount)}</AppText><AppText color="success" variant="bodyStrong">{loan.interestRate}%/năm</AppText></View><ProgressBar value={percent} /><View style={styles.rowBetween}><AppText color="mutedForeground" variant="caption">Đã huy động {formatVnd(loan.fundedAmount)}</AppText><AppText color="mutedForeground" variant="caption">{percent}%</AppText></View><AppButton onPress={() => router.push(`/loans/${loan.id}` as Href)}>Xem cơ hội</AppButton></InfoCard>;
});

export function HomeDashboardScreen() {
  const router = useRouter();
  const theme = useTheme();
  return <AppScreen right={<View style={[styles.notification, { backgroundColor: theme.input, borderColor: theme.border }]}><Bell color={theme.foreground} size={19} /></View>}><View style={styles.greeting}><AppText color="mutedForeground" variant="body">Chào buổi tối,</AppText><AppText variant="display">Minh Khang</AppText><AppText color="mutedForeground" variant="caption">Tổng quan tài chính của bạn được cập nhật hôm nay.</AppText></View><InfoCard style={styles.walletHero}><View style={styles.rowBetween}><View><AppText color="mutedForeground" variant="caption">Số dư khả dụng</AppText><AppText variant="display">{formatVnd(mockWallet.availableBalance)}</AppText></View><WalletCards color={theme.primary} size={30} /></View><View style={styles.walletActions}><AppButton onPress={() => router.push('/wallet/deposit')}>Nạp tiền</AppButton><AppButton onPress={() => router.push('/wallet/withdraw')}>Rút tiền</AppButton></View></InfoCard><View style={styles.twoColumns}><StatCard caption="2 khoản đang hoạt động" icon={TrendingUp} label="Tổng đầu tư" value={formatVnd(23_000_000)} tone="success"/><StatCard caption="Kỳ tới: 20/07" icon={CalendarClock} label="Lợi tức dự kiến" value={formatVnd(2_670_000)} tone="primary"/></View><SectionHeader actionLabel="Tất cả" onAction={() => router.push('/marketplace')} title="Thao tác nhanh"/><View style={styles.quickActions}><QuickAction icon={Search} label="Khám phá" onPress={() => router.push('/marketplace')} /><QuickAction icon={HandCoins} label="Vay vốn" onPress={() => router.push('/loans/apply')} /><QuickAction icon={Landmark} label="Ví tiền" onPress={() => router.push('/wallet')} /><QuickAction icon={BriefcaseBusiness} label="Danh mục" onPress={() => router.push('/portfolio')} /></View><SectionHeader actionLabel="Xem thêm" onAction={() => router.push('/marketplace')} title="Cơ hội phù hợp"/><LoanPreview loan={mockLoans[0]} /><SectionHeader actionLabel="Lịch sử" onAction={() => router.push('/transactions')} title="Giao dịch gần đây"/>{mockTransactions.slice(0, 2).map((item) => <ListRow icon={item.amount > 0 ? CircleDollarSign : WalletCards} key={item.id} subtitle={item.date} title={item.title} tone={item.amount > 0 ? 'success' : 'primary'} value={formatSignedVnd(item.amount)} />)}</AppScreen>;
}

function QuickAction({ icon: Icon, label, onPress }: { icon: typeof Search; label: string; onPress: () => void }) {
  const theme = useTheme();
  return <AnimatedPressable accessibilityLabel={label} accessibilityRole="button" onPress={onPress} scaleTo={0.96} style={styles.quickAction}><View style={[styles.quickIcon, { backgroundColor: theme.input }]}><Icon color={theme.primary} size={21} /></View><AppText style={styles.quickLabel} variant="caption">{label}</AppText></AnimatedPressable>;
}

export function MarketplaceScreen() {
  const router = useRouter();
  const theme = useTheme();
  return <AppScreen title="Khám phá khoản vay" subtitle="Cơ hội được chấm điểm và xác minh"><InfoCard><View style={[styles.search, { backgroundColor: theme.input, borderColor: theme.border }]}><Search color={theme.mutedForeground} size={18}/><AppText color="mutedForeground" variant="body">Tìm theo mục đích hoặc mã khoản vay</AppText></View><View style={styles.filters}><StatusBadge label="Tất cả" tone="primary"/><StatusBadge label="Rủi ro thấp" tone="success"/><StatusBadge label="12 - 18 tháng" tone="neutral"/></View></InfoCard><SectionHeader actionLabel="Sắp xếp: Phù hợp" onAction={() => undefined} title="Đang huy động"/>{mockLoans.map((loan) => <LoanPreview key={loan.id} loan={loan} />)}<RiskNotice/><AppText color="mutedForeground" style={styles.disclaimer} variant="caption">Thông tin hồ sơ được hiển thị nhằm hỗ trợ quyết định đầu tư. Hãy đánh giá khả năng chịu rủi ro của bạn trước khi đầu tư.</AppText><View style={styles.spacer}/><AppButton onPress={() => router.push('/loans/apply')}>Đăng ký vay vốn</AppButton></AppScreen>;
}

export function PortfolioScreen() {
  const router = useRouter();
  const theme = useTheme();
  return <AppScreen title="Danh mục đầu tư" subtitle="Theo dõi hiệu quả và dòng tiền đầu tư"><View style={styles.twoColumns}><StatCard icon={TrendingUp} label="Đã đầu tư" value={formatVnd(23_000_000)} tone="primary"/><StatCard icon={CircleDollarSign} label="Lợi tức dự kiến" value={formatVnd(2_670_000)} tone="success"/></View><InfoCard><View style={styles.rowBetween}><View><AppText color="mutedForeground" variant="caption">Hiệu suất danh mục</AppText><AppText variant="display">11,9%</AppText></View><StatusBadge label="Ổn định" tone="success"/></View><View style={styles.bars}>{[34, 48, 41, 62, 56, 74, 68].map((height, index) => <View key={index} style={[styles.bar, { backgroundColor: index === 6 ? theme.success : theme.primary, height }]} />)}</View><AppText color="mutedForeground" variant="caption">Lợi tức dự kiến theo năm, cập nhật ngày 16/07/2026</AppText></InfoCard><SectionHeader actionLabel="Khám phá" onAction={() => router.push('/marketplace')} title="Khoản đầu tư đang hoạt động"/>{mockInvestments.map((investment) => <InfoCard key={investment.id}><View style={styles.rowBetween}><View style={styles.grow}><AppText variant="bodyStrong">{investment.borrowerName}</AppText><AppText color="mutedForeground" variant="caption">{investment.id} · Kỳ tới {investment.nextPayment}</AppText></View><StatusBadge label={investment.status} tone="success"/></View><View style={styles.rowBetween}><AppText variant="title">{formatVnd(investment.amount)}</AppText><AppText color="success" variant="bodyStrong">+{formatVnd(investment.expectedReturn)}</AppText></View><AppButton onPress={() => router.push(`/investments/${investment.id}` as Href)}>Xem chi tiết</AppButton></InfoCard>)}</AppScreen>;
}

const styles = StyleSheet.create({
  greeting: { gap: spacing.xxs }, notification: { alignItems: 'center', borderRadius: 20, borderWidth: 1, height: 40, justifyContent: 'center', position: 'absolute', right: 0, top: 0, width: 40 }, walletHero: { gap: spacing.lg }, rowBetween: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between' }, grow: { flex: 1, gap: spacing.xxs }, walletActions: { flexDirection: 'row', gap: spacing.sm }, twoColumns: { flexDirection: 'row', gap: spacing.sm }, quickActions: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between' }, quickAction: { alignItems: 'center', flex: 1, gap: spacing.xs }, quickIcon: { alignItems: 'center', borderRadius: 18, height: 52, justifyContent: 'center', width: 52 }, quickLabel: { textAlign: 'center' }, search: { alignItems: 'center', borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, minHeight: 50, paddingHorizontal: spacing.md }, filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }, disclaimer: { textAlign: 'center' }, spacer: { height: 2 }, bars: { alignItems: 'flex-end', flexDirection: 'row', gap: spacing.sm, height: 86, justifyContent: 'space-between' }, bar: { borderRadius: 6, flex: 1, maxWidth: 34 },
});
