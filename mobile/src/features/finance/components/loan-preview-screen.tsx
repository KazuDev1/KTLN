import { Calendar, Landmark, AlertCircle, Percent, Banknote, CreditCard, TrendingUp, CircleAlert, ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View, StyleSheet, ScrollView, Image, TouchableOpacity } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { EmptyState, ErrorState, LoadingState } from '@/components/finance/finance-ui';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { typography, iconSizes } from '@/theme/tokens';

function StyledCard({ title, subtitle, icon, children, rightAction, onHeaderPress }: any) {
  const theme = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.input,
        borderColor: theme.border,
        borderRadius: 16,
        borderWidth: 1,
        paddingHorizontal: 10,
        paddingTop: 12,
        paddingBottom: children ? 4 : 12,
        width: '100%',
      }}
    >
      <TouchableOpacity
        activeOpacity={onHeaderPress ? 0.7 : 1}
        disabled={!onHeaderPress}
        onPress={onHeaderPress}
        style={{ alignItems: 'center', flexDirection: 'row', marginBottom: children ? 12 : 0 }}
      >
        <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, marginRight: 12, padding: 4 }}>
          {icon}
        </View>
        <View style={{ flex: 1 }}>
          <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
            {title}
          </AppText>
          {subtitle && (
            <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
              {subtitle}
            </AppText>
          )}
        </View>
        {rightAction}
      </TouchableOpacity>
      {children ? (
        <>
          <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />
          <View>{children}</View>
        </>
      ) : null}
    </View>
  );
}

function StyledRow({ icon, label, labelSubtitle, value, valueSubtitle, isLast, valueStyle }: any) {
  const theme = useTheme();
  return (
    <View>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8, flex: 1, alignItems: 'center', marginRight: 8 }}>
          {icon}
          <View style={{ flex: 1 }}>
            <AppText color="mutedForeground" numberOfLines={1} style={{ fontSize: typography.fontSize.sm }} variant="body">
              {label}
            </AppText>
            {labelSubtitle && <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs, marginTop: 2 }}>{labelSubtitle}</AppText>}
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <AppText style={[{ color: theme.foreground, fontSize: typography.fontSize.sm, fontWeight: '600', textAlign: 'right' }, valueStyle]} variant="bodyStrong">
            {value}
          </AppText>
          {valueSubtitle && <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs, marginTop: 2, textAlign: 'right' }}>{valueSubtitle}</AppText>}
        </View>
      </View>
      {!isLast && <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} />}
    </View>
  );
}

export function LoanPreviewScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();
  const { draftId } = useLocalSearchParams<{ draftId: string }>();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>();
  const [isTableExpanded, setIsTableExpanded] = useState(true);
  
  const resource = useFinanceResource(useCallback(() => {
    if (!draftId) return Promise.reject(new Error('Missing draft ID'));
    return financeApi.previewRepayment(draftId);
  }, [draftId]));

  if (resource.loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader subtitle={t('finance.loanPreview.subtitle')} title={t('finance.loanPreview.title')} onBack={() => router.back()} />
        <LoadingState />
      </View>
    );
  }
  if (resource.error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader subtitle={t('finance.loanPreview.subtitle')} title={t('finance.loanPreview.title')} onBack={() => router.back()} />
        <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} />
      </View>
    );
  }
  if (!resource.data) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader subtitle={t('finance.loanPreview.subtitle')} title={t('finance.loanPreview.title')} onBack={() => router.back()} />
        <EmptyState message="Không thể tải dự toán." title="Lỗi" />
      </View>
    );
  }

  const preview = resource.data;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        subtitle={t('finance.loanPreview.subtitle')}
        title={t('finance.loanPreview.title')}
        onBack={() => router.back()}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: 24,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 6 }}>
          <StyledCard 
            title={t('finance.loanPreview.loanOverview')}
            subtitle={t('finance.loanPreview.basicInfo')}
            icon={
              <Image
                source={require('../../../../assets/illustrations/profile_user_icon.png')}
                style={{ height: 26, width: 26 }}
              />
            }
          >
            {/* THÔNG TIN KHOẢN VAY */}
            <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs, fontWeight: '700', marginTop: 6, marginBottom: 4 }} variant="caption">
              {t('finance.loanPreview.loanInfoSection')}
            </AppText>

            <StyledRow 
              icon={<Banknote color="#6B7280" size={iconSizes.lg} />} 
              label={t('finance.loanPreview.loanAmount')}
              value={formatVnd(preview.principal)} 
            />
            <StyledRow 
              icon={<Percent color="#6B7280" size={iconSizes.lg} />} 
              label={t('finance.loanPreview.interestRate')}
              value={`${preview.acceptedInterestRatePerPeriod}% / ${
                preview.repaymentFrequencyType === 'MONTHS' || !preview.repaymentFrequencyType
                  ? t('finance.loanPreview.perMonth')
                  : t('finance.loanPreview.perPeriod')
              }`} 
            />
            {preview.annualInterestRate ? (
              <StyledRow 
                icon={<Percent color="#6B7280" size={iconSizes.lg} />} 
                label={t('finance.loanPreview.nominalAnnualRate')}
                value={`${preview.annualInterestRate}% / ${t('finance.loanPreview.perYear')}`} 
              />
            ) : null}
            <StyledRow 
              icon={<Percent color="#6B7280" size={iconSizes.lg} />} 
              label={t('finance.loanPreview.effectiveInterestRate')}
              value={`${
                preview.principal > 0
                  ? ((preview.totalInterest / preview.principal) * 100)
                      .toFixed(2)
                      .replace(/\.00$/, '')
                  : 0
              }%`} 
              valueSubtitle={`(${preview.termMonths || preview.numberOfRepayments} ${t('finance.loanPreview.months')})`}
            />
            <StyledRow 
              icon={<Calendar color="#6B7280" size={iconSizes.lg} />} 
              label={t('finance.loanPreview.loanTerm')}
              value={`${preview.termMonths || preview.numberOfRepayments} ${t('finance.loanPreview.months')}`} 
            />
            <StyledRow 
              icon={<Landmark color="#6B7280" size={iconSizes.lg} />} 
              label={t('finance.loanPreview.interestCalculationMethod')}
              value={
                preview.interestCalculationMethod === 'FLAT'
                  ? t('finance.loanPreview.flat')
                  : t('finance.loanPreview.decliningBalance')
              } 
              isLast
            />

            <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed', marginVertical: 8 }} />

            {/* CHI PHÍ DỰ KIẾN */}
            <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs, fontWeight: '700', marginBottom: 4 }} variant="caption">
              {t('finance.loanPreview.estimatedCostSection')}
            </AppText>

            <StyledRow 
              icon={<TrendingUp color="#6B7280" size={iconSizes.lg} />} 
              label={t('finance.loanPreview.estimatedTotalInterest')}
              value={formatVnd(preview.totalInterest)} 
            />
            <StyledRow
              icon={<CreditCard color="#6B7280" size={iconSizes.lg} />}
              label={t('finance.loanPreview.platformServiceFee')}
              value={formatVnd(preview.platformFee ?? 0)}
            />
            <StyledRow
              icon={<TrendingUp color="#6B7280" size={iconSizes.lg} />}
              label={t('finance.loanPreview.totalLoanCost')}
              value={formatVnd(preview.totalCost ?? preview.totalRepayment)}
            />
            <StyledRow 
              icon={<CreditCard color="#6B7280" size={iconSizes.lg} />} 
              label={t('finance.loanPreview.estimatedTotalRepayment')}
              value={formatVnd(preview.totalRepayment)} 
              valueStyle={{ fontWeight: '700', fontSize: typography.fontSize.base }}
              isLast
            />
          </StyledCard>

          <StyledCard 
            title={`Chi tiết ${preview.numberOfRepayments} kỳ`}
            subtitle="Lịch thanh toán dự kiến"
            icon={
              <Image
                source={require('../../../../assets/illustrations/profile_settings_icon.png')}
                style={{ height: 26, width: 26 }}
              />
            }
            onHeaderPress={() => setIsTableExpanded(!isTableExpanded)}
            rightAction={
              <View style={{ padding: 4 }}>
                {isTableExpanded ? (
                  <ChevronUp color="#6B7280" size={20} />
                ) : (
                  <ChevronDown color="#6B7280" size={20} />
                )}
              </View>
            }
          >
            {isTableExpanded ? (
              <>
                {/* Table Header */}
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: 2 }}>
                  <AppText color="mutedForeground" style={{ width: 36, fontSize: typography.fontSize.xs, fontWeight: '700' }} variant="caption">
                    KỲ
                  </AppText>
                  <AppText color="mutedForeground" style={{ flex: 1, fontSize: typography.fontSize.xs, fontWeight: '700' }} variant="caption">
                    HẠN TRẢ
                  </AppText>
                  <AppText color="mutedForeground" style={{ flex: 1, fontSize: typography.fontSize.xs, fontWeight: '700', textAlign: 'right' }} variant="caption">
                    GỐC
                  </AppText>
                  <AppText color="mutedForeground" style={{ flex: 1, fontSize: typography.fontSize.xs, fontWeight: '700', textAlign: 'right' }} variant="caption">
                    LÃI
                  </AppText>
                  <AppText color="mutedForeground" style={{ flex: 1.1, fontSize: typography.fontSize.xs, fontWeight: '700', textAlign: 'right' }} variant="caption">
                    TỔNG
                  </AppText>
                </View>

                {/* Table Rows */}
                {preview.installments.map((inst, idx) => (
                  <View key={idx}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
                      <AppText style={{ width: 36, fontSize: typography.fontSize.xs, fontWeight: '600', color: theme.foreground }}>
                        {inst.installmentNumber}
                      </AppText>

                      <AppText color="mutedForeground" style={{ flex: 1, fontSize: typography.fontSize.xs - 1 }}>
                        {new Date(inst.dueDate).toLocaleDateString('vi-VN')}
                      </AppText>

                      <AppText color="mutedForeground" style={{ flex: 1, fontSize: typography.fontSize.xs - 1, textAlign: 'right' }}>
                        {formatVnd(inst.principal)}
                      </AppText>

                      <AppText color="mutedForeground" style={{ flex: 1, fontSize: typography.fontSize.xs - 1, textAlign: 'right' }}>
                        {formatVnd(inst.interest)}
                      </AppText>

                      <AppText style={{ flex: 1.1, fontSize: typography.fontSize.xs, fontWeight: '700', color: theme.foreground, textAlign: 'right' }}>
                        {formatVnd(inst.total)}
                      </AppText>
                    </View>
                    {idx < preview.installments.length - 1 && (
                      <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} />
                    )}
                  </View>
                ))}
              </>
            ) : null}
          </StyledCard>

          {submitError ? (
            <View style={{ backgroundColor: `${theme.destructive}15`, padding: 10, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <CircleAlert color={theme.destructive} size={16} />
              <AppText color="destructive" variant="caption" style={{ flex: 1, fontSize: typography.fontSize.xs }}>{submitError}</AppText>
            </View>
          ) : null}

          <View style={{ marginTop: 10 }}>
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
            >
              Nộp yêu cầu vay
            </AppButton>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
