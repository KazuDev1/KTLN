import { CircleDollarSign } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState } from '@/components/finance/finance-ui';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';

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
        <ListRow icon={CircleDollarSign} title="Lãi suất yêu cầu" value={`${preview.acceptedInterestRatePerPeriod}% / kỳ`} />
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
