import { Calendar, CircleDollarSign, AlertCircle } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, LoadingState } from '@/components/finance/finance-ui';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';

function StyledCard({ title, subtitle, icon, children }: any) {
  const theme = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.input,
        borderColor: theme.border,
        borderRadius: 16,
        borderWidth: 1,
        paddingHorizontal: 12,
        paddingTop: 14,
        paddingBottom: 6,
        marginBottom: 16,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', marginBottom: 12 }}>
        <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, marginRight: 12, padding: 6 }}>
          {icon}
        </View>
        <View style={{ flex: 1 }}>
          <AppText style={{ fontSize: 16, fontWeight: '700' }} variant="bodyStrong">
            {title}
          </AppText>
          {subtitle && (
            <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 2 }} variant="caption">
              {subtitle}
            </AppText>
          )}
        </View>
      </View>
      <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />
      {children}
    </View>
  );
}

function StyledRow({ icon, label, labelSubtitle, value, valueSubtitle, isLast }: any) {
  const theme = useTheme();
  return (
    <View>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12 }}>
        <View style={{ flexDirection: 'row', gap: 10, flex: 1, alignItems: 'center' }}>
          {icon}
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <AppText color="mutedForeground" style={{ fontSize: 14 }} variant="body">
              {label}
            </AppText>
            {labelSubtitle && <AppText color="mutedForeground" style={{ fontSize: 12, marginTop: 2 }}>{labelSubtitle}</AppText>}
          </View>
        </View>
        <View style={{ alignItems: 'flex-end', marginLeft: 16, justifyContent: 'center' }}>
          <AppText style={{ color: theme.foreground, fontSize: 14, fontWeight: '600' }} variant="bodyStrong">
            {value}
          </AppText>
          {valueSubtitle && <AppText color="mutedForeground" style={{ fontSize: 12, marginTop: 2 }}>{valueSubtitle}</AppText>}
        </View>
      </View>
      {!isLast && <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} />}
    </View>
  );
}

export function LoanPreviewScreen() {
  const router = useRouter();
  const theme = useTheme();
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
      <ScrollView contentContainerStyle={{ padding: 16 }} showsVerticalScrollIndicator={false}>
        <StyledCard 
          title="Tổng quan khoản vay" 
          subtitle="Các thông tin cơ bản"
          icon={<CircleDollarSign color="#2563EB" size={24} />}
        >
          <StyledRow 
            icon={<CircleDollarSign color="#6B7280" size={20} />} 
            label="Số tiền vay" 
            value={formatVnd(preview.principal)} 
          />
          <StyledRow 
            icon={<CircleDollarSign color="#6B7280" size={20} />} 
            label="Lãi suất yêu cầu" 
            value={`${preview.acceptedInterestRatePerPeriod}% / kỳ`} 
          />
          <StyledRow 
            icon={<CircleDollarSign color="#6B7280" size={20} />} 
            label="Tổng lãi dự kiến" 
            value={formatVnd(preview.totalInterest)} 
          />
          <StyledRow 
            icon={<CircleDollarSign color="#6B7280" size={20} />} 
            label="Tổng phải trả" 
            value={formatVnd(preview.totalRepayment)} 
            isLast
          />
          <View style={{ backgroundColor: `${theme.warning}15`, padding: 12, borderRadius: 8, marginTop: 8, marginBottom: 8, flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
            <AlertCircle color={theme.warning} size={18} style={{ marginTop: 2 }} />
            <AppText color="warning" variant="caption" style={{ flex: 1, fontSize: 12, lineHeight: 18 }}>
              Lưu ý: Bảng tính này dựa trên cấu hình sản phẩm hiện tại và mang tính chất ước tính. Lịch trả nợ chính thức sẽ được tạo sau khi giải ngân.
            </AppText>
          </View>
        </StyledCard>

        <StyledCard 
          title={`Chi tiết ${preview.numberOfRepayments} kỳ`}
          subtitle="Lịch thanh toán dự kiến"
          icon={<Calendar color="#2563EB" size={24} />}
        >
          {preview.installments.map((inst, idx) => (
            <StyledRow 
              key={idx}
              icon={<Calendar color="#6B7280" size={20} />}
              label={`Kỳ ${inst.installmentNumber}`}
              labelSubtitle={new Date(inst.dueDate).toLocaleDateString('vi-VN')}
              value={formatVnd(inst.total)}
              valueSubtitle={`Gốc: ${formatVnd(inst.principal)} | Lãi: ${formatVnd(inst.interest)}`}
              isLast={idx === preview.installments.length - 1}
            />
          ))}
        </StyledCard>

        {submitError ? (
          <View style={{ marginBottom: 16 }}>
            <AppText color="destructive" variant="caption">{submitError}</AppText>
          </View>
        ) : null}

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
          style={{ marginBottom: 12 }}
        >
          Nộp yêu cầu vay
        </AppButton>
        <AppButton variant="outline" onPress={() => router.back()} style={{ marginBottom: 24 }}>
          Quay lại chỉnh sửa
        </AppButton>
      </ScrollView>
    </AppScreen>
  );
}
