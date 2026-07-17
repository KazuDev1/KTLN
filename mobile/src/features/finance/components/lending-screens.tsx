import { Building2, CalendarClock, CheckCircle2, CircleDollarSign, FileText, Landmark, ShieldCheck, Upload, UserRound, WalletCards } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AmountActionForm } from '@/components/finance/action-forms';
import { AppScreen, InfoCard, ListRow, ProgressBar, RiskNotice, SectionHeader, StatusBadge } from '@/components/finance/finance-ui';
import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { mockLoans, mockRepayments, mockWallet } from '@/features/finance/data/mock-finance';
import { fundingPercent, formatVnd } from '@/features/finance/utils/formatters';
import { useToast } from '@/components/ui/toast';
import { useTheme } from '@/hooks/use-theme';
import { spacing } from '@/theme/tokens';

export function LoanDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const loan = mockLoans.find((item) => item.id === id) ?? mockLoans[0];
  const percent = fundingPercent(loan.fundedAmount, loan.amount);
  return <AppScreen backHref="/marketplace" title="Chi tiết khoản vay" subtitle={loan.id}><InfoCard><View style={styles.rowBetween}><View style={styles.grow}><AppText variant="title">{loan.borrowerName}</AppText><AppText color="mutedForeground" variant="caption">Người vay cá nhân · Điểm tín dụng {loan.riskScore}</AppText></View><StatusBadge label={loan.verification === 'verified' ? 'Đã xác minh' : 'Đang xác minh'} tone={loan.verification === 'verified' ? 'success' : 'warning'}/></View><AppText variant="bodyStrong">{loan.purpose}</AppText><ProgressBar value={percent}/><View style={styles.rowBetween}><AppText color="mutedForeground" variant="caption">Đã huy động {formatVnd(loan.fundedAmount)}</AppText><AppText color="primary" variant="bodyStrong">{percent}%</AppText></View></InfoCard><View style={styles.grid}><Metric label="Yêu cầu vay" value={formatVnd(loan.amount)}/><Metric label="Lãi suất" value={`${loan.interestRate}%/năm`}/><Metric label="Kỳ hạn" value={`${loan.durationMonths} tháng`}/><Metric label="Trả hàng tháng" value={formatVnd(loan.monthlyPayment)}/></View><SectionHeader title="Thông tin khoản vay"/><InfoCard><ListRow icon={ShieldCheck} subtitle="Kiểm tra giấy tờ và đối chiếu thông tin" title="Xác minh hồ sơ" value="Đạt"/><ListRow icon={CalendarClock} subtitle="Gốc và lãi giảm dần hàng tháng" title="Phương thức trả nợ" value="Hàng tháng"/><ListRow icon={FileText} subtitle="Hợp đồng lao động và báo cáo thu nhập" title="Tài liệu hỗ trợ" value="2 tệp"/></InfoCard><SectionHeader title="Ước tính đầu tư"/><InfoCard><View style={styles.rowBetween}><AppText color="mutedForeground" variant="body">Đầu tư 5.000.000 ₫</AppText><AppText color="success" variant="bodyStrong">≈ {formatVnd(725_000)}</AppText></View><AppText color="mutedForeground" variant="caption">Lợi tức dự kiến trong toàn kỳ, trước thuế và phí áp dụng.</AppText></InfoCard><RiskNotice/><AppButton onPress={() => router.push(`/investments/invest?loanId=${loan.id}`)}>Đầu tư vào khoản vay</AppButton></AppScreen>;
}

export function MyLoansScreen() {
  const router = useRouter();
  return <AppScreen backHref="/home" title="Khoản vay của tôi" subtitle="Theo dõi hồ sơ và nghĩa vụ thanh toán"><View style={styles.grid}><Metric label="Đang hoạt động" value="1 khoản"/><Metric label="Kỳ gần nhất" value="15/07/2026"/></View><SectionHeader title="Khoản vay đang hoạt động"/><InfoCard><ListRow icon={CircleDollarSign} subtitle="Còn lại 62.208.000 ₫ · 12/18 kỳ" title="Mở rộng kinh doanh" value="Đang trả" onPress={() => router.push('/loans/repayment-schedule')}/><ProgressBar value={34}/></InfoCard><SectionHeader title="Hồ sơ gần đây"/><InfoCard><ListRow icon={FileText} subtitle="Dự kiến phản hồi trong 1 - 2 ngày làm việc" title="LNAPP-2026-1048" value="Đang thẩm định" onPress={() => router.push('/loans/application-review')}/></InfoCard></AppScreen>;
}

function Metric({ label, value }: { label: string; value: string }) { return <InfoCard style={styles.metric}><AppText color="mutedForeground" variant="caption">{label}</AppText><AppText variant="bodyStrong">{value}</AppText></InfoCard>; }

const loanSteps = ['Khoản vay', 'Thu nhập', 'Thông tin', 'Tài liệu'];
export function LoanApplyScreen() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  return <AppScreen backHref="/home" title="Đăng ký vay vốn" subtitle={`Bước ${step + 1}/${loanSteps.length}: ${loanSteps[step]}`}><View style={styles.stepper}>{loanSteps.map((item, index) => <View key={item} style={styles.stepItem}><View style={[styles.stepDot, { opacity: index <= step ? 1 : 0.35 }]}><AppText variant="caption">{index + 1}</AppText></View><AppText color={index <= step ? 'foreground' : 'mutedForeground'} variant="caption">{item}</AppText></View>)}</View><LoanStepContent step={step}/><View style={styles.rowBetween}>{step > 0 ? <AppButton onPress={() => setStep(step - 1)}>Quay lại</AppButton> : <View/>}<AppButton onPress={() => step === loanSteps.length - 1 ? router.push('/loans/application-review') : setStep(step + 1)}>{step === loanSteps.length - 1 ? 'Xem lại hồ sơ' : 'Tiếp tục'}</AppButton></View></AppScreen>;
}

function LoanStepContent({ step }: { step: number }) {
  const labels = [
    ['Số tiền cần vay', '50.000.000 ₫', 'Mục đích vay', 'Mở rộng kinh doanh'],
    ['Thu nhập hàng tháng', '20.000.000 ₫', 'Khoản nợ hiện có', 'Không có'],
    ['Tình trạng việc làm', 'Nhân viên toàn thời gian', 'Tài khoản nhận tiền', 'Vietcombank · **** 4821'],
    ['Giấy tờ tùy thân', 'Đã tải lên', 'Chứng từ thu nhập', 'Đã tải lên'],
  ][step];
  return <InfoCard>{[0, 2].map((index) => <ListRow icon={step === 3 ? Upload : step === 2 ? Building2 : CircleDollarSign} key={labels[index]} subtitle={labels[index + 1]} title={labels[index]} />)}<AppText color="mutedForeground" variant="caption">Bạn có thể chỉnh sửa các thông tin này ở bước xem lại trước khi gửi.</AppText></InfoCard>;
}

export function LoanApplicationReviewScreen() {
  const router = useRouter();
  return <AppScreen backHref="/loans/apply" title="Xem lại hồ sơ" subtitle="Kiểm tra thông tin trước khi gửi"><InfoCard><ListRow icon={CircleDollarSign} subtitle="Mở rộng kinh doanh · 18 tháng" title="50.000.000 ₫" value="Chỉnh sửa"/><ListRow icon={UserRound} subtitle="20.000.000 ₫/tháng · Nhân viên toàn thời gian" title="Thông tin thu nhập" value="Chỉnh sửa"/><ListRow icon={Landmark} subtitle="Vietcombank · **** 4821" title="Tài khoản nhận tiền" value="Chỉnh sửa"/></InfoCard><InfoCard><View style={styles.rowBetween}><ShieldCheck size={20}/><AppText style={styles.grow} variant="body">Tôi xác nhận thông tin đã cung cấp là chính xác và đồng ý để P2P Lending thẩm định hồ sơ.</AppText></View></InfoCard><AppButton onPress={() => router.push('/loans/application-success')}>Gửi hồ sơ vay</AppButton></AppScreen>;
}

export function LoanApplicationSuccessScreen() {
  const router = useRouter();
  const theme = useTheme();
  return <AppScreen title="Đã gửi hồ sơ"><InfoCard style={styles.success}><CheckCircle2 color={theme.success} size={46}/><AppText variant="title">Gửi hồ sơ thành công</AppText><AppText color="mutedForeground" style={styles.center} variant="body">Mã hồ sơ LNAPP-2026-1048. Chúng tôi sẽ phản hồi kết quả thẩm định trong 1 - 2 ngày làm việc.</AppText><StatusBadge label="Đang thẩm định" tone="warning"/></InfoCard><AppButton onPress={() => router.replace('/home')}>Về trang chủ</AppButton></AppScreen>;
}

export function RepaymentScheduleScreen() {
  return <AppScreen backHref="/home" title="Lịch trả nợ" subtitle="LN-2026-0184 · Trả góp hàng tháng">{mockRepayments.map((item) => <InfoCard key={item.id}><View style={styles.rowBetween}><View><AppText variant="bodyStrong">Kỳ thanh toán {item.id.slice(-2)}</AppText><AppText color="mutedForeground" variant="caption">Hạn thanh toán: {item.dueDate}</AppText></View><StatusBadge label={item.status} tone={item.status === 'Đã thanh toán' ? 'success' : item.status === 'Sắp đến hạn' ? 'warning' : 'neutral'}/></View><View style={styles.rowBetween}><AppText color="mutedForeground" variant="caption">Gốc {formatVnd(item.principal)} · Lãi {formatVnd(item.interest)}</AppText><AppText variant="bodyStrong">{formatVnd(item.principal + item.interest)}</AppText></View></InfoCard>)}</AppScreen>;
}

export function MakePaymentScreen() {
  const router = useRouter();
  const toast = useToast();
  return <AppScreen backHref="/loans/repayment-schedule" title="Thanh toán khoản vay" subtitle={`Số dư ví: ${formatVnd(mockWallet.availableBalance)}`}><InfoCard><ListRow icon={CalendarClock} subtitle="Hạn ngày 15/07/2026" title="Kỳ thanh toán tháng 07" value={formatVnd(5_184_000)}/><ListRow icon={WalletCards} subtitle="Ví P2P Lending" title="Nguồn thanh toán" value="Đủ số dư"/></InfoCard><AmountActionForm buttonLabel="Xác nhận thanh toán" helper="Phí giao dịch: 0 ₫. Thanh toán sẽ được ghi nhận ngay khi thành công." label="Số tiền thanh toán" onSubmit={() => { toast.showSuccess({ message: 'Thanh toán đã được ghi nhận.' }); router.replace('/loans/repayment-schedule'); }}/></AppScreen>;
}

const styles = StyleSheet.create({ rowBetween: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between' }, grow: { flex: 1, gap: spacing.xxs }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }, metric: { flex: 1, minWidth: '45%' }, stepper: { flexDirection: 'row', justifyContent: 'space-between' }, stepItem: { alignItems: 'center', flex: 1, gap: spacing.xs }, stepDot: { alignItems: 'center', backgroundColor: '#63B3FF', borderRadius: 14, height: 28, justifyContent: 'center', width: 28 }, success: { alignItems: 'center' }, center: { textAlign: 'center' }, });
