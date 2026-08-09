import { CircleDollarSign } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState, ProgressBar } from '@/components/finance/finance-ui';
import {
  ApiLoan,
  apiErrorMessage,
  financeApi,
  financeConstraints,
  isApiUuid,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { fundingPercent, formatVnd } from '@/features/finance/utils/formatters';

function LoanSummary({ loan, onInvest }: { loan: ApiLoan; onInvest?: () => void }) {
  const amount = Number(loan.amount);
  const funded = Number(loan.fundedAmount);
  return <InfoCard><ListRow icon={CircleDollarSign} subtitle={`Kỳ hạn ${loan.termMonths} tháng · ${loan.status}`} title={loan.purpose} value={formatVnd(amount)} /><ProgressBar value={fundingPercent(funded, amount)} /><AppText color="mutedForeground" variant="caption">Đã huy động {formatVnd(funded)}</AppText>{onInvest ? <AppButton onPress={onInvest}>Đầu tư vào khoản vay</AppButton> : null}</InfoCard>;
}

export function LoanDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const loan = resource.data?.find((item) => item.id === id);
  return <AppScreen backHref="/marketplace" title="Chi tiết khoản vay">{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : loan ? <LoanSummary loan={loan} onInvest={() => router.push(`/investments/invest?loanId=${loan.id}`)} /> : <EmptyState message="Khoản vay không tồn tại hoặc không còn mở để đầu tư." title="Không tìm thấy khoản vay" />}</AppScreen>;
}

export function MyLoansScreen() {
  const router = useRouter();
  const resource = useFinanceResource(useCallback(() => financeApi.borrowerLoans(), []));
  return <AppScreen backHref="/home" title="Khoản vay của tôi">{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : resource.data?.length ? resource.data.map((loan) => <LoanSummary key={loan.id} loan={loan} />) : <EmptyState actionLabel="Đăng ký vay" message="Bạn chưa có khoản vay nào." onAction={() => router.push('/loans/apply')} title="Chưa có khoản vay" />}</AppScreen>;
}

export function LoanApplyScreen() {
  const router = useRouter();
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState('');
  const [termMonths, setTermMonths] = useState('12');
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  async function submit() {
    const numericAmount = Number(amount.replace(/[^0-9.]/g, ''));
    const numericTerm = Number(termMonths);
    if (
      !Number.isFinite(numericAmount) ||
      numericAmount < financeConstraints.loanMinimum ||
      numericAmount > financeConstraints.loanMaximum ||
      purpose.trim().length < financeConstraints.loanPurposeMinimumLength ||
      !Number.isInteger(numericTerm) ||
      numericTerm < financeConstraints.termMonthsMinimum ||
      numericTerm > financeConstraints.termMonthsMaximum
    ) {
      setError('Số tiền vay phải từ 1.000.000 đến 2.000.000.000 VNĐ, mục đích tối thiểu 5 ký tự và kỳ hạn từ 1 đến 60 tháng.');
      return;
    }
    setSubmitting(true); setError(undefined);
    try { await financeApi.createLoan(numericAmount, purpose.trim(), numericTerm); router.replace('/loans'); }
    catch (reason) { setError(apiErrorMessage(reason)); }
    finally { setSubmitting(false); }
  }
  return <AppScreen backHref="/home" title="Đăng ký vay vốn" subtitle="Hồ sơ được gửi trực tiếp tới API."><InfoCard><AppInput keyboardType="numeric" label="Số tiền cần vay" onChangeText={setAmount} placeholder="Nhập số tiền" value={amount} /><AppInput label="Mục đích vay" onChangeText={setPurpose} placeholder="Nhập mục đích vay" value={purpose} /><AppInput keyboardType="numeric" label="Kỳ hạn (tháng)" onChangeText={setTermMonths} value={termMonths} />{error ? <AppText color="destructive" variant="caption">{error}</AppText> : null}<AppButton disabled={submitting} loading={submitting} onPress={() => void submit()}>Gửi hồ sơ vay</AppButton></InfoCard></AppScreen>;
}

export function LoanApplicationReviewScreen() { return <AppScreen title="Xem lại hồ sơ"><EmptyState actionLabel="Quay lại hồ sơ" message="Hồ sơ chỉ được tạo sau khi bạn gửi đầy đủ thông tin trên biểu mẫu vay." onAction={() => undefined} title="Chưa có hồ sơ nháp" /></AppScreen>; }
export function LoanApplicationSuccessScreen() { return <AppScreen title="Hồ sơ vay"><EmptyState message="Trạng thái hồ sơ sẽ hiển thị trong danh sách khoản vay sau khi API xử lý." title="Kiểm tra khoản vay của bạn" /></AppScreen>; }
export function RepaymentScheduleScreen() { return <AppScreen title="Lịch trả nợ"><EmptyState message="Chọn một khoản vay đã được cấp để xem lịch trả nợ từ API." title="Chưa có lịch trả nợ" /></AppScreen>; }

export function MakePaymentScreen() {
  const [loanId, setLoanId] = useState('');
  const [amount, setAmount] = useState('');
  const [smartOtp, setSmartOtp] = useState('');
  const [message, setMessage] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  async function submit() {
    if (!/^\d{6}$/.test(smartOtp)) { setMessage('Nhập Smart OTP gồm 6 chữ số.'); return; }
    const numericAmount = Number(amount.replace(/[^0-9.]/g, ''));
    if (!isApiUuid(loanId) || !Number.isFinite(numericAmount) || numericAmount < financeConstraints.repaymentMinimum) { setMessage('Vui lòng nhập mã khoản vay hợp lệ và số tiền thanh toán từ 1 VNĐ.'); return; }
    setSubmitting(true); setMessage(undefined);
    try { await financeApi.requestRepayment(loanId, numericAmount, smartOtp); setMessage('Yêu cầu thanh toán đã được gửi.'); }
    catch (reason) { setMessage(apiErrorMessage(reason)); }
    finally { setSubmitting(false); }
  }
  return <AppScreen title="Thanh toán khoản vay"><InfoCard><AppInput label="Mã khoản vay" onChangeText={setLoanId} value={loanId} /><AppInput keyboardType="numeric" label="Số tiền thanh toán" onChangeText={setAmount} value={amount} /><AppInput keyboardType="number-pad" label="Smart OTP" maxLength={6} onChangeText={setSmartOtp} placeholder="Nhập 6 chữ số" value={smartOtp} />{message ? <AppText color="mutedForeground" variant="caption">{message}</AppText> : null}<AppButton disabled={submitting} loading={submitting} onPress={() => void submit()}>Gửi yêu cầu thanh toán</AppButton></InfoCard></AppScreen>;
}
