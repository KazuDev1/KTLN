import { Calendar, Landmark, Percent, Banknote, CreditCard, TrendingUp, CircleAlert } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { View, ScrollView, Image } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { EmptyState, ErrorState, LoadingState } from '@/components/finance/finance-ui';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  apiErrorMessage,
  financeApi,
  useFinanceResource,
  type ApiRepaymentPreview,
  type CreateLoanDraftRequest,
  type LocalLoanSupportingDocument,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { typography, iconSizes } from '@/theme/tokens';

import { StyledCard, StyledRow } from './premium-ui';

export function LoanPreviewScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();
  const {
    amount,
    loanIntent,
    loanProductId,
    purpose,
    requestedInterestRate,
    termMonths,
    preview: serializedPreview,
    previewInput: serializedPreviewInput,
    supportingDocuments: serializedSupportingDocuments,
    step,
  } = useLocalSearchParams<{
    amount?: string;
    loanIntent?: string;
    loanProductId?: string;
    purpose?: string;
    requestedInterestRate?: string;
    termMonths?: string;
    preview?: string;
    previewInput?: string;
    supportingDocuments?: string;
    step?: string;
  }>();
  const previewInput = useMemo(() => {
    if (!loanProductId || !amount || !termMonths || !requestedInterestRate || !loanIntent) return null;
    const parsed = {
      amount: Number(amount),
      loanProductId: Number(loanProductId),
      loanIntent,
      purpose: purpose ?? '',
      requestedInterestRate: Number(requestedInterestRate),
      termMonths: Number(termMonths),
    };
    if (
      !Number.isFinite(parsed.amount) ||
      !Number.isInteger(parsed.loanProductId) ||
      !Number.isInteger(parsed.termMonths) ||
      !Number.isFinite(parsed.requestedInterestRate)
    ) {
      return null;
    }
    return parsed;
  }, [amount, loanIntent, loanProductId, purpose, requestedInterestRate, termMonths]);
  const cachedPreview = useMemo<ApiRepaymentPreview | null>(() => {
    if (typeof serializedPreview !== 'string') return null;
    try {
      return JSON.parse(serializedPreview) as ApiRepaymentPreview;
    } catch {
      return null;
    }
  }, [serializedPreview]);
  const cachedPreviewInput = useMemo<Omit<CreateLoanDraftRequest, 'previewFingerprint'> | null>(() => {
    if (typeof serializedPreviewInput !== 'string') return null;
    try {
      return JSON.parse(serializedPreviewInput) as Omit<CreateLoanDraftRequest, 'previewFingerprint'>;
    } catch {
      return null;
    }
  }, [serializedPreviewInput]);
  const initialSupportingDocuments = useMemo<LocalLoanSupportingDocument[]>(() => {
    if (typeof serializedSupportingDocuments !== 'string') return [];
    try {
      const parsed = JSON.parse(serializedSupportingDocuments) as LocalLoanSupportingDocument[];
      return Array.isArray(parsed) ? parsed.map((document) => ({ ...document, status: 'PENDING' as const })) : [];
    } catch {
      return [];
    }
  }, [serializedSupportingDocuments]);
  const isDetailsScreen = step === '2' || Boolean(serializedPreview);
  const previewTitle = `${t('finance.loanPreview.title')} ${isDetailsScreen ? '2/2' : '1/2'}`;
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>();
  const [supportingDocuments, setSupportingDocuments] = useState<LocalLoanSupportingDocument[]>(initialSupportingDocuments);
  const submitLockRef = useRef(false);

  const uploadSupportingDocuments = async (loanId: string): Promise<boolean> => {
    const pending = supportingDocuments.filter((document) => document.status !== 'UPLOADED');
    if (!pending.length) return true;
    let failed = false;
    for (const document of pending) {
      setSupportingDocuments((current) => current.map((item) => item.localId === document.localId ? { ...item, status: 'UPLOADING', error: undefined } : item));
      try {
        await financeApi.uploadSupportingDocument(loanId, document);
        setSupportingDocuments((current) => current.map((item) => item.localId === document.localId ? { ...item, status: 'UPLOADED', error: undefined } : item));
      } catch (reason) {
        failed = true;
        setSupportingDocuments((current) => current.map((item) => item.localId === document.localId ? { ...item, status: 'FAILED', error: apiErrorMessage(reason) } : item));
      }
    }
    return !failed;
  };
  
  const resource = useFinanceResource(useCallback(() => {
    if (isDetailsScreen) {
      return cachedPreview
        ? Promise.resolve(cachedPreview)
        : Promise.reject(new Error('Missing loan repayment preview'));
    }
    if (!previewInput) return Promise.reject(new Error('Missing loan preview input'));
    return financeApi.previewRepaymentFromInput(previewInput);
  }, [cachedPreview, isDetailsScreen, previewInput]));

  if (resource.loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader subtitle={t('finance.loanPreview.subtitle')} title={previewTitle} onBack={() => router.back()} />
        <LoadingState />
      </View>
    );
  }
  if (resource.error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader subtitle={t('finance.loanPreview.subtitle')} title={previewTitle} onBack={() => router.back()} />
        <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} />
      </View>
    );
  }
  if (!resource.data) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader subtitle={t('finance.loanPreview.subtitle')} title={previewTitle} onBack={() => router.back()} />
        <EmptyState message="Không thể tải dự toán." title="Lỗi" />
      </View>
    );
  }

  const preview = resource.data;
  const activePreviewInput = isDetailsScreen ? cachedPreviewInput : previewInput;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        subtitle={t('finance.loanPreview.subtitle')}
        title={previewTitle}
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
          {!isDetailsScreen ? (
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
              label={`${t('finance.loanPreview.effectiveInterestRate')} (${preview.termMonths || preview.numberOfRepayments} ${t('finance.loanPreview.months')})`}
              value={`${
                preview.principal > 0
                  ? ((preview.totalInterest / preview.principal) * 100)
                      .toFixed(2)
                      .replace(/\.00$/, '')
                  : 0
              }%`} 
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
          ) : null}

          {isDetailsScreen ? (
          <StyledCard 
            title={`Chi tiết ${preview.numberOfRepayments} kỳ`}
            subtitle="Lịch thanh toán dự kiến"
            icon={
              <Image
                source={require('../../../../assets/illustrations/profile_settings_icon.png')}
                style={{ height: 26, width: 26 }}
              />
            }
          >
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
          </StyledCard>
          ) : null}

          {isDetailsScreen ? (
          <>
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
                if (!preview || !activePreviewInput || submitLockRef.current) return;
                submitLockRef.current = true;
                setSubmitting(true);
                setSubmitError(undefined);
                try {
                  const draft = await financeApi.createLoanDraft({
                    ...activePreviewInput,
                    previewFingerprint: preview.previewFingerprint,
                  });
                  if (draft.status !== 'DRAFT') {
                    setSubmitError(
                      draft.status === 'SUBMITTED'
                        ? t('finance.loanPreview.alreadySubmitted' as any)
                        : t('finance.loanPreview.notDraft' as any),
                    );
                    return;
                  }
                  if (!(await uploadSupportingDocuments(draft.id))) {
                    setSubmitError(t('finance.loanPreview.supportingDocumentsUploadFailed' as any));
                    return;
                  }
                  await financeApi.ensureLoanApplicationContract(draft.id);
                  router.replace({
                    pathname: '/(app)/loans/review',
                    params: { loanId: draft.id },
                  });
                } catch (reason: any) {
                  if (reason?.code === 'LOAN_PREVIEW_STALE') {
                    setSubmitError('Điều khoản sản phẩm đã thay đổi. Vui lòng xem lại lịch trả nợ dự kiến.');
                    resource.reload();
                  } else {
                    setSubmitError(apiErrorMessage(reason));
                  }
                } finally {
                  submitLockRef.current = false;
                  setSubmitting(false);
                }
              }}
              textStyle={{ fontSize: 13 }}
            >
              {supportingDocuments.some((document) => document.status === 'FAILED')
                ? t('finance.loanPreview.supportingDocumentsRetry' as any)
                : t('finance.loanPreview.reviewApplication' as any)}
            </AppButton>
          </View>
          </>
          ) : (
          <View style={{ marginTop: 10 }}>
            <AppButton
              onPress={() => {
                if (!preview || !previewInput) return;
                router.push({
                  pathname: '/loans/preview-details',
                  params: {
                    step: '2',
                    preview: JSON.stringify(preview),
                    previewInput: JSON.stringify(previewInput),
                    supportingDocuments: JSON.stringify(supportingDocuments),
                  },
                });
              }}
              textStyle={{ fontSize: 13 }}
            >
              {t('finance.loanPreview.next' as any)}
            </AppButton>
          </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
