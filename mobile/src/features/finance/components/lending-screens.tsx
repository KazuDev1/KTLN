import { CircleDollarSign } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState, ProgressBar } from '@/components/finance/finance-ui';
import {
  ApiLoan,
  ApiLoanProduct,
  ApiRepaymentPreview,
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
  const resource = useFinanceResource(useCallback(() => financeApi.loanProducts(), []));
  
  const [selectedProductId, setSelectedProductId] = useState<number>();
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState('');
  const [termMonths, setTermMonths] = useState('');
  const [expectedDisbursementDate, setExpectedDisbursementDate] = useState(() => new Date(Date.now() + 86400000).toISOString().split('T')[0]);
  const [receivingAccountId, setReceivingAccountId] = useState('');
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  const selectedProduct = resource.data?.find((p) => p.id === selectedProductId);

  async function submit() {
    if (!selectedProduct) return;
    const numericAmount = Number(amount.replace(/[^0-9.]/g, ''));
    const numericTerm = Number(termMonths);
    if (!Number.isFinite(numericAmount) || !Number.isInteger(numericTerm) || purpose.trim().length < 5) {
      setError('Vui lòng nhập số tiền, thời hạn hợp lệ và mục đích tối thiểu 5 ký tự.');
      return;
    }
    setSubmitting(true); setError(undefined);
    try { 
      const draft = await financeApi.createLoanDraft({
        loanProductId: selectedProduct.id,
        amount: numericAmount,
        termMonths: numericTerm,
        purpose: purpose.trim(),
        expectedDisbursementDate: expectedDisbursementDate ? new Date(expectedDisbursementDate).toISOString() : new Date(Date.now() + 86400000).toISOString(),
        receivingAccountId: receivingAccountId || undefined,
      }); 
      router.push(`/loans/preview?draftId=${draft.id}`); 
    }
    catch (reason) { setError(apiErrorMessage(reason)); }
    finally { setSubmitting(false); }
  }

  if (resource.loading) return <AppScreen title="Đăng ký vay vốn"><LoadingState /></AppScreen>;
  if (resource.error) return <AppScreen title="Đăng ký vay vốn"><ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /></AppScreen>;
  if (!resource.data || resource.data.length === 0) return <AppScreen title="Đăng ký vay vốn"><EmptyState message="Hiện không có sản phẩm vay nào phù hợp với bạn." title="Không có gói vay" /></AppScreen>;

  if (!selectedProduct) {
    return (
      <AppScreen backHref="/home" title="Chọn gói vay">
        {resource.data.map((p) => (
          <InfoCard key={p.id}>
            <ListRow icon={CircleDollarSign} title={p.name} subtitle={p.description || p.shortName} value="" />
            <AppButton onPress={() => {
              setSelectedProductId(p.id);
              setAmount(String(p.principal.default || ''));
              setTermMonths(String(p.term.default || ''));
            }}>Chọn vay gói này</AppButton>
          </InfoCard>
        ))}
      </AppScreen>
    );
  }

  return (
    <AppScreen backHref="/home" title="Đăng ký vay vốn" subtitle={"Sản phẩm: " + selectedProduct.name}>
      <InfoCard>
        <AppInput keyboardType="numeric" label="Số tiền cần vay" onChangeText={setAmount} placeholder="Nhập số tiền" value={amount} />
        <AppInput label="Mục đích vay" onChangeText={setPurpose} placeholder="Nhập mục đích vay" value={purpose} />
        <AppInput keyboardType="numeric" label="Kỳ hạn (tháng)" onChangeText={setTermMonths} value={termMonths} />
        <AppInput label="Ngày dự kiến giải ngân (YYYY-MM-DD)" onChangeText={setExpectedDisbursementDate} value={expectedDisbursementDate} />
        <AppInput label="Tài khoản nhận tiền (Tùy chọn)" onChangeText={setReceivingAccountId} placeholder="Nhập Account ID hoặc để trống" value={receivingAccountId} />
        {error ? <AppText color="destructive" variant="caption">{error}</AppText> : null}
        <AppButton disabled={submitting} loading={submitting} onPress={() => void submit()}>Tạo yêu cầu vay (Draft)</AppButton>
        <AppButton onPress={() => setSelectedProductId(undefined)}>Chọn gói khác</AppButton>
      </InfoCard>
    </AppScreen>
  );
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

export function LoanPreviewScreen() {
  const router = useRouter();
  const { draftId } = useLocalSearchParams<{ draftId: string }>();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>();
  
  const resource = useFinanceResource(useCallback(() => {
    if (!draftId) return Promise.reject(new Error('Missing draft ID'));
    return financeApi.previewRepayment(draftId);
  }, [draftId]));

  if (resource.loading) return <AppScreen title="Dự toán khoản vay"><LoadingState /></AppScreen>;
  if (resource.error) return <AppScreen title="Dự toán khoản vay"><ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /></AppScreen>;
  if (!resource.data) return <AppScreen title="Dự toán khoản vay"><EmptyState message="Không thể tải dự toán." title="Lỗi" /></AppScreen>;

  const preview = resource.data;

  return (
    <AppScreen backHref="/loans/apply" title="Dự toán khoản vay" subtitle="Đây chỉ là lịch trả nợ ước tính">
      <InfoCard>
        <ListRow icon={CircleDollarSign} title="Số tiền vay" value={formatVnd(preview.principal)} />
        <ListRow icon={CircleDollarSign} title="Tổng lãi dự kiến" value={formatVnd(preview.totalInterest)} />
        <ListRow icon={CircleDollarSign} title="Tổng phải trả" value={formatVnd(preview.totalRepayment)} />
        <AppText color="mutedForeground" variant="caption" style={{ marginTop: 8 }}>
          Lưu ý: Bảng tính này dựa trên cấu hình sản phẩm hiện tại và mang tính chất ước tính. Lịch trả nợ chính thức sẽ được tạo sau khi giải ngân.
        </AppText>
      </InfoCard>

      <AppText variant="title" style={{ marginTop: 16, marginBottom: 8, paddingHorizontal: 16 }}>
        Chi tiết các kỳ (Tổng: {preview.numberOfRepayments} kỳ)
      </AppText>

      {preview.installments.map((inst, idx) => (
        <InfoCard key={idx}>
          <ListRow 
            icon={CircleDollarSign} 
            title={`Kỳ ${inst.installmentNumber} - ${new Date(inst.dueDate).toLocaleDateString('vi-VN')}`} 
            subtitle={`Gốc: ${formatVnd(inst.principal)} | Lãi: ${formatVnd(inst.interest)}`}
            value={formatVnd(inst.total)} 
          />
        </InfoCard>
      ))}

      {submitError ? (
        <View style={{ paddingHorizontal: 16 }}>
          <AppText color="destructive" variant="caption">{submitError}</AppText>
        </View>
      ) : null}

      <View style={{ padding: 16 }}>
        <AppButton 
          disabled={submitting} 
          loading={submitting} 
          onPress={async () => {
            if (!draftId || !preview) return;
            setSubmitting(true);
            setSubmitError(undefined);
            try {
              await financeApi.submitLoanDraft(draftId, preview.previewFingerprint);
              router.push('/loans');
            } catch (reason: any) {
              if (reason?.code === 'LOAN_PREVIEW_STALE') {
                setSubmitError('Điều khoản sản phẩm đã thay đổi. Vui lòng xem lại lịch trả nợ dự kiến.');
                resource.reload();
              } else {
                setSubmitError(apiErrorMessage(reason));
              }
            } finally {
              setSubmitting(false);
            }
          }} 
          style={{ marginBottom: 8 }}
        >
          Nộp yêu cầu vay
        </AppButton>
        <AppButton onPress={() => router.push('/loans')} style={{ marginBottom: 8 }}>Về danh sách khoản vay</AppButton>
        <AppButton onPress={() => router.back()}>Quay lại chỉnh sửa</AppButton>
      </View>
    </AppScreen>
  );
}
