import { modernBankingColors } from '@/theme/tokens';
import {
  Calendar,
  CreditCard,
  Banknote,
  TrendingUp,
  Percent,
  Coins,
  Receipt,
  Info,
  CircleAlert,
  ArrowRight,
  FileText,
  Clock,
  Paperclip,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { View, ScrollView, Pressable, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { EmptyState, ErrorState, LoadingState } from '@/components/finance/finance-ui';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  apiErrorMessage,
  FinanceApiError,
  financeApi,
  useFinanceResource,
  type ApiRepaymentPreview,
  type CreateLoanDraftRequest,
  type LocalLoanSupportingDocument,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

export function LoanPreviewScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale, t } = useI18n();
  const insets = useSafeAreaInsets();

  // Clear line divider colors matching user's flat design preference
  const solidDividerColor = isDark ? 'rgba(255, 255, 255, 0.18)' : modernBankingColors.border;
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.22)' : modernBankingColors.border;
  const rowDividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.border;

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
  const [activeTab, setActiveTab] = useState<'overview' | 'schedule'>(isDetailsScreen ? 'schedule' : 'overview');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>();
  const [supportingDocuments, setSupportingDocuments] = useState<LocalLoanSupportingDocument[]>(initialSupportingDocuments);
  const [preparedLoanId, setPreparedLoanId] = useState<string | null>(null);
  const [isScheduleExpanded, setIsScheduleExpanded] = useState(false);
  const submitLockRef = useRef(false);

  const supportingDocumentErrorMessage = (reason: unknown) => {
    if (!(reason instanceof FinanceApiError)) {
      return t('finance.loanPreview.supportingDocumentsNetworkFailed');
    }
    if (reason.status === 0) {
      return t('finance.loanPreview.supportingDocumentsNetworkFailed');
    }
    if (
      reason.code === 'LOAN_SUPPORTING_DOCUMENT_INVALID_TYPE' ||
      reason.code === 'LOAN_SUPPORTING_DOCUMENT_TOO_LARGE' ||
      reason.code === 'LIMIT_FILE_SIZE' ||
      reason.status === 413
    ) {
      return t('finance.loanApply.form.supportingDocumentsInvalid');
    }
    if (reason.code === 'LOAN_DOCUMENT_UNAVAILABLE' || reason.status >= 500) {
      return t('finance.loanPreview.supportingDocumentsStorageFailed');
    }
    return t('finance.loanPreview.supportingDocumentsUploadFailed');
  };

  const uploadSingleSupportingDocument = async (loanId: string, localId: string): Promise<boolean> => {
    const document = supportingDocuments.find((item) => item.localId === localId);
    if (!document || document.status === 'UPLOADED') return true;
    setSupportingDocuments((current) =>
      current.map((item) => (item.localId === localId ? { ...item, status: 'UPLOADING', error: undefined } : item))
    );
    try {
      await financeApi.uploadSupportingDocument(loanId, document);
      setSupportingDocuments((current) =>
        current.map((item) => (item.localId === localId ? { ...item, status: 'UPLOADED', error: undefined } : item))
      );
      return true;
    } catch (reason) {
      setSupportingDocuments((current) =>
        current.map((item) =>
          item.localId === localId
            ? { ...item, status: 'FAILED', error: supportingDocumentErrorMessage(reason) }
            : item,
        )
      );
      return false;
    }
  };

  const uploadSupportingDocuments = async (loanId: string): Promise<boolean> => {
    const pending = supportingDocuments.filter((document) => document.status !== 'UPLOADED');
    if (!pending.length) return true;
    let success = true;
    for (const document of pending) {
      if (!(await uploadSingleSupportingDocument(loanId, document.localId))) success = false;
    }
    return success;
  };

  const finalizePreparedLoan = async (loanId: string) => {
    await financeApi.ensureLoanApplicationContract(loanId);
    router.replace({
      pathname: '/(app)/loans/review',
      params: { loanId },
    });
  };

  const retrySupportingDocuments = async () => {
    if (!preparedLoanId || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setSubmitError(undefined);
    try {
      if (!(await uploadSupportingDocuments(preparedLoanId))) {
        setSubmitError(t('finance.loanPreview.supportingDocumentsUploadFailed'));
        return;
      }
      await finalizePreparedLoan(preparedLoanId);
    } catch (reason) {
      setSubmitError(apiErrorMessage(reason));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const retrySingleDocument = async (localId: string) => {
    if (!preparedLoanId || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setSubmitError(undefined);
    try {
      if (!(await uploadSingleSupportingDocument(preparedLoanId, localId))) {
        setSubmitError(t('finance.loanPreview.supportingDocumentsUploadFailed'));
        return;
      }
      const otherPending = supportingDocuments.some(
        (document) => document.localId !== localId && document.status !== 'UPLOADED',
      );
      if (!otherPending) await finalizePreparedLoan(preparedLoanId);
    } catch (reason) {
      setSubmitError(apiErrorMessage(reason));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const removeSupportingDocument = (localId: string) => {
    setSupportingDocuments((current) =>
      current.filter((document) =>
        document.localId !== localId ||
        (document.status !== 'PENDING' && document.status !== 'FAILED'),
      ),
    );
    setSubmitError(undefined);
  };

  const resource = useFinanceResource(
    useCallback(() => {
      if (isDetailsScreen) {
        return cachedPreview
          ? Promise.resolve(cachedPreview)
          : Promise.reject(new Error('Missing loan repayment preview'));
      }
      if (!previewInput) return Promise.reject(new Error('Missing loan preview input'));
      return financeApi.previewRepaymentFromInput(previewInput);
    }, [cachedPreview, isDetailsScreen, previewInput])
  );

  const activePreviewInput = isDetailsScreen ? cachedPreviewInput : previewInput;

  const handleSubmit = async () => {
    if (!resource.data || (!activePreviewInput && !preparedLoanId) || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setSubmitError(undefined);
    try {
      let loanId = preparedLoanId;
      if (!loanId) {
        if (!activePreviewInput) return;
        const recoveredLoan = await financeApi.recoverLoanApplication(
          resource.data.previewFingerprint,
        );
        loanId = recoveredLoan?.id ?? null;

        if (!loanId) {
          const preparedLoan = await financeApi.submitLoanApplication({
            ...activePreviewInput,
            previewFingerprint: resource.data.previewFingerprint,
          });
          const isPendingSignature =
            preparedLoan.status === 'PENDING_SIGNATURE' ||
            (preparedLoan.status === 'SUBMITTED' &&
              preparedLoan.applicationSignatureStatus !== 'SIGNED');
          if (!isPendingSignature) {
            setSubmitError(t('finance.loanPreview.notSubmitted'));
            return;
          }
          loanId = preparedLoan.id;
        }
        setPreparedLoanId(loanId);
      }
      if (!(await uploadSupportingDocuments(loanId))) {
        setSubmitError(t('finance.loanPreview.supportingDocumentsUploadFailed'));
        return;
      }
      await finalizePreparedLoan(loanId);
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
  };

  if (resource.loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => router.back()}
          subtitle={t('finance.loanPreview.subtitle')}
          title={t('finance.loanPreview.title')}
        />
        <LoadingState />
      </View>
    );
  }

  if (resource.error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => router.back()}
          subtitle={t('finance.loanPreview.subtitle')}
          title={t('finance.loanPreview.title')}
        />
        <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} />
      </View>
    );
  }

  if (!resource.data) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => router.back()}
          subtitle={t('finance.loanPreview.subtitle')}
          title={t('finance.loanPreview.title')}
        />
        <EmptyState message="Không thể tải dự toán." title="Lỗi" />
      </View>
    );
  }

  const preview = resource.data;
  const firstInstallment = preview.installments?.[0];
  const firstInstallmentTotal =
    firstInstallment?.total ?? (preview.totalRepayment / (preview.numberOfRepayments || 1));

  const effectiveRate =
    preview.principal > 0
      ? ((preview.totalInterest / preview.principal) * 100).toFixed(2).replace(/\.00$/, '')
      : '0';

  const periodUnit =
    preview.repaymentFrequencyType === 'MONTHS' || !preview.repaymentFrequencyType
      ? t('finance.loanPreview.perMonth')
      : t('finance.loanPreview.perPeriod');

  const calcMethod =
    preview.interestCalculationMethod === 'FLAT'
      ? t('finance.loanPreview.flat')
      : t('finance.loanPreview.decliningBalance');

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      {/* Header */}
      <GradientHeader
        onBack={() => router.back()}
        subtitle={t('finance.loanPreview.subtitle')}
        title={t('finance.loanPreview.title')}
      />

      {/* Segmented Tab Switcher (Flat) */}
      <View style={[styles.tabBarContainer, { borderBottomColor: solidDividerColor }]}>
        <View style={[styles.tabBarShell, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : modernBankingColors.surfaceSecondary }]}>
          <Pressable
            onPress={() => setActiveTab('overview')}
            style={[
              styles.tabItem,
              activeTab === 'overview' && [
                styles.tabItemActive,
                {
                  backgroundColor: isDark ? '#1E293B' : modernBankingColors.surface,
                  borderColor: isDark ? 'rgba(255,255,255,0.12)' : modernBankingColors.border,
                },
              ],
            ]}
          >
            <FileText
              color={activeTab === 'overview' ? theme.primary : theme.mutedForeground}
              size={15}
            />
            <AppText
              numberOfLines={1}
              style={[
                styles.tabText,
                {
                  color: activeTab === 'overview' ? theme.foreground : theme.mutedForeground,
                  fontWeight: activeTab === 'overview' ? '700' : '600',
                },
              ]}
            >
              Tổng quan dự toán
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => setActiveTab('schedule')}
            style={[
              styles.tabItem,
              activeTab === 'schedule' && [
                styles.tabItemActive,
                {
                  backgroundColor: isDark ? '#1E293B' : modernBankingColors.surface,
                  borderColor: isDark ? 'rgba(255,255,255,0.12)' : modernBankingColors.border,
                },
              ],
            ]}
          >
            <Calendar
              color={activeTab === 'schedule' ? theme.primary : theme.mutedForeground}
              size={15}
            />
            <AppText
              numberOfLines={1}
              style={[
                styles.tabText,
                {
                  color: activeTab === 'schedule' ? theme.foreground : theme.mutedForeground,
                  fontWeight: activeTab === 'schedule' ? '700' : '600',
                },
              ]}
            >
              Lịch trả nợ ({preview.numberOfRepayments} kỳ)
            </AppText>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ================= TAB 1: TỔNG QUAN DỰ TOÁN ================= */}
        {activeTab === 'overview' ? (
          <View style={styles.tabContentBlock}>
            {/* Hero KPI Summary Banner (Flat) */}
            <View
              style={[
                styles.heroBanner,
                {
                  backgroundColor: isDark ? 'rgba(240, 167, 56, 0.12)' : modernBankingColors.warningBackground,
                  borderColor: isDark ? 'rgba(240, 167, 56, 0.3)' : modernBankingColors.border,
                },
              ]}
            >
              <View style={styles.heroBannerTop}>
                <View
                  style={[
                    styles.heroIconBox,
                    { backgroundColor: isDark ? 'rgba(240, 167, 56, 0.22)' : 'rgba(217, 119, 6, 0.14)' },
                  ]}
                >
                  <Coins color={theme.primary} size={18} strokeWidth={2.2} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.heroLabel} variant="caption">
                    SỐ TIỀN TRẢ MỖI KỲ (ƯỚC TÍNH)
                  </AppText>
                  <View style={{ alignItems: 'baseline', flexDirection: 'row', gap: 4 }}>
                    <AppText style={[styles.heroAmount, { color: theme.primary }]} variant="title">
                      ~{formatVnd(firstInstallmentTotal, locale)}
                    </AppText>
                    <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '600' }}>
                      / {periodUnit}
                    </AppText>
                  </View>
                </View>
                <View
                  style={[
                    styles.tagBadge,
                    { backgroundColor: isDark ? 'rgba(240, 167, 56, 0.25)' : '#FDE68A' },
                  ]}
                >
                  <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '700' }}>
                    {preview.numberOfRepayments} kỳ
                  </AppText>
                </View>
              </View>

              {/* Đường kẻ ngang trong banner */}
              <View
                style={[
                  styles.heroDivider,
                  { backgroundColor: isDark ? 'rgba(240, 167, 56, 0.2)' : 'rgba(217, 119, 6, 0.18)' },
                ]}
              />

              {/* 4 Flat KPI Grid Boxes */}
              <View style={styles.kpiGrid}>
                <View style={[styles.kpiBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
                  <AppText style={styles.kpiLabel}>SỐ TIỀN VAY</AppText>
                  <AppText numberOfLines={1} style={[styles.kpiValue, { color: theme.foreground }]}>
                    {formatVnd(preview.principal, locale)}
                  </AppText>
                </View>

                <View style={[styles.kpiBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
                  <AppText style={styles.kpiLabel}>LÃI SUẤT</AppText>
                  <AppText numberOfLines={1} style={[styles.kpiValue, { color: theme.foreground }]}>
                    {preview.acceptedInterestRatePerPeriod}% / {periodUnit}
                  </AppText>
                </View>

                <View style={[styles.kpiBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
                  <AppText style={styles.kpiLabel}>TỔNG TIỀN LÃI</AppText>
                  <AppText numberOfLines={1} style={[styles.kpiValue, { color: modernBankingColors.warning }]}>
                    {formatVnd(preview.totalInterest, locale)}
                  </AppText>
                </View>

                <View style={[styles.kpiBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
                  <AppText style={styles.kpiLabel}>TỔNG PHẢI TRẢ</AppText>
                  <AppText numberOfLines={1} style={[styles.kpiValue, { color: theme.primary }]}>
                    {formatVnd(preview.totalRepayment, locale)}
                  </AppText>
                </View>
              </View>
            </View>

            {/* Phân vùng: Nét đứt rõ ràng sau Hero Banner */}
            <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

            {/* SECTION 1: Thông số khoản vay (Flat) */}
            <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.sectionTitleRow}>
                <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                  <View
                    style={[
                      styles.sectionIconBox,
                      { backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight },
                    ]}
                  >
                    <CreditCard color={isDark ? '#60A5FA' : modernBankingColors.primary} size={14} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.sectionHeaderTitle} variant="bodyStrong">
                      {t('finance.loanPreview.loanOverview')}
                    </AppText>
                    <AppText color="mutedForeground" style={styles.sectionHeaderSubtitle} variant="caption">
                      {t('finance.loanPreview.basicInfo')}
                    </AppText>
                  </View>
                </View>
                <View
                  style={[
                    styles.tagBadge,
                    { backgroundColor: isDark ? 'rgba(59, 130, 246, 0.18)' : '#DBEAFE' },
                  ]}
                >
                  <AppText style={{ color: isDark ? '#93C5FD' : modernBankingColors.primary, fontSize: 13, fontWeight: '700' }}>
                    Mô phỏng
                  </AppText>
                </View>
              </View>

              {/* Đường nét đậm phân cách dưới tiêu đề */}
              <View style={[styles.solidHairline, { backgroundColor: solidDividerColor }]} />

              {/* Detail Rows */}
              <View style={styles.detailRowsWrapper}>
                <View style={styles.flatRow}>
                  <View style={styles.rowLabelGroup}>
                    <Banknote color={theme.mutedForeground} size={14} />
                    <AppText color="mutedForeground" style={styles.rowLabelText}>
                      {t('finance.loanPreview.loanAmount')}
                    </AppText>
                  </View>
                  <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                    {formatVnd(preview.principal, locale)}
                  </AppText>
                </View>
                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

                <View style={styles.flatRow}>
                  <View style={styles.rowLabelGroup}>
                    <Calendar color={theme.mutedForeground} size={14} />
                    <AppText color="mutedForeground" style={styles.rowLabelText}>
                      {t('finance.loanPreview.loanTerm')}
                    </AppText>
                  </View>
                  <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                    {preview.termMonths || preview.numberOfRepayments} {t('finance.loanPreview.months')}
                  </AppText>
                </View>
                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

                <View style={styles.flatRow}>
                  <View style={styles.rowLabelGroup}>
                    <Clock color={theme.mutedForeground} size={14} />
                    <AppText color="mutedForeground" style={styles.rowLabelText}>
                      Số kỳ thanh toán
                    </AppText>
                  </View>
                  <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                    {preview.numberOfRepayments} kỳ ({periodUnit})
                  </AppText>
                </View>
                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

                <View style={styles.flatRow}>
                  <View style={styles.rowLabelGroup}>
                    <Percent color={theme.mutedForeground} size={14} />
                    <AppText color="mutedForeground" style={styles.rowLabelText}>
                      {t('finance.loanPreview.interestRate')}
                    </AppText>
                  </View>
                  <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                    {preview.acceptedInterestRatePerPeriod}% / {periodUnit}
                  </AppText>
                </View>

                {preview.annualInterestRate ? (
                  <>
                    <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />
                    <View style={styles.flatRow}>
                      <View style={styles.rowLabelGroup}>
                        <Percent color={theme.mutedForeground} size={14} />
                        <AppText color="mutedForeground" style={styles.rowLabelText}>
                          {t('finance.loanPreview.nominalAnnualRate')}
                        </AppText>
                      </View>
                      <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                        {preview.annualInterestRate}% / {t('finance.loanPreview.perYear')}
                      </AppText>
                    </View>
                  </>
                ) : null}

                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />
                <View style={styles.flatRow}>
                  <View style={styles.rowLabelGroup}>
                    <TrendingUp color={theme.mutedForeground} size={14} />
                    <AppText color="mutedForeground" style={styles.rowLabelText}>
                      {t('finance.loanPreview.effectiveInterestRate')}
                    </AppText>
                  </View>
                  <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                    {effectiveRate}% ({preview.termMonths || preview.numberOfRepayments} {t('finance.loanPreview.months')})
                  </AppText>
                </View>
                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

                <View style={styles.flatRow}>
                  <View style={styles.rowLabelGroup}>
                    <Receipt color={theme.mutedForeground} size={14} />
                    <AppText color="mutedForeground" style={styles.rowLabelText}>
                      {t('finance.loanPreview.interestCalculationMethod')}
                    </AppText>
                  </View>
                  <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                    {calcMethod}
                  </AppText>
                </View>
              </View>
            </View>

            {/* Phân vùng: Nét đứt giữa Section 1 và 2 */}
            <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

            {/* SECTION 2: Chi phí & Nghĩa vụ thanh toán (Flat) */}
            <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.sectionTitleRow}>
                <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                  <View
                    style={[
                      styles.sectionIconBox,
                      { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground },
                    ]}
                  >
                    <Receipt color={isDark ? '#34D399' : modernBankingColors.success} size={14} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.sectionHeaderTitle} variant="bodyStrong">
                      {t('finance.loanPreview.estimatedCostSection')}
                    </AppText>
                    <AppText color="mutedForeground" style={styles.sectionHeaderSubtitle} variant="caption">
                      Chi tiết các khoản phí và tổng nghĩa vụ thanh toán
                    </AppText>
                  </View>
                </View>
              </View>

              {/* Đường nét đậm phân cách dưới tiêu đề */}
              <View style={[styles.solidHairline, { backgroundColor: solidDividerColor }]} />

              {/* Detail Rows */}
              <View style={styles.detailRowsWrapper}>
                <View style={styles.flatRow}>
                  <AppText color="mutedForeground" style={styles.rowLabelText}>
                    Khoản vay (gốc)
                  </AppText>
                  <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                    {formatVnd(preview.principal, locale)}
                  </AppText>
                </View>
                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

                <View style={styles.flatRow}>
                  <AppText color="mutedForeground" style={styles.rowLabelText}>
                    Phí nền tảng (thu một lần khi giải ngân)
                  </AppText>
                  <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                    {formatVnd(preview.platformFee ?? 0, locale)}
                  </AppText>
                </View>
                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

                <View style={styles.flatRow}>
                  <AppText color="mutedForeground" style={styles.rowLabelText}>
                    Bạn thực nhận
                  </AppText>
                  <AppText style={[styles.rowValueText, { color: modernBankingColors.success, fontWeight: '700' }]}>
                    {formatVnd(preview.netDisbursementAmount ?? (preview.principal - preview.platformFee), locale)}
                  </AppText>
                </View>
                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

                <View style={styles.flatRow}>
                  <AppText color="mutedForeground" style={styles.rowLabelText}>
                    {t('finance.loanPreview.estimatedTotalInterest')}
                  </AppText>
                  <AppText style={[styles.rowValueText, { color: modernBankingColors.warning, fontWeight: '700' }]}>
                    {formatVnd(preview.totalInterest, locale)}
                  </AppText>
                </View>
                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

                <View style={styles.flatRow}>
                  <AppText color="mutedForeground" style={styles.rowLabelText}>
                    {t('finance.loanPreview.totalLoanCost')} (Lãi + Phí)
                  </AppText>
                  <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                    {formatVnd(preview.totalCost ?? preview.totalRepayment, locale)}
                  </AppText>
                </View>
                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

                {/* Highlight Total Repayment */}
                <View style={[styles.flatRow, { paddingVertical: 9 }]}>
                  <View style={{ flex: 1 }}>
                    <AppText style={[styles.rowLabelText, { color: theme.foreground, fontWeight: '700', fontSize: 14 }]}>
                      {t('finance.loanPreview.estimatedTotalRepayment')}
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                      Gồm gốc, lãi và phí theo kỳ; không gồm phí nền tảng đã thu lúc giải ngân
                    </AppText>
                  </View>
                  <AppText style={[styles.rowValueHighlight, { color: theme.primary }]}>
                    {formatVnd(preview.expectedTotalRepayment ?? preview.totalRepayment, locale)}
                  </AppText>
                </View>
              </View>
            </View>

            {/* SECTION 3: Tài liệu đính kèm (nếu có) */}
            {supportingDocuments.length > 0 ? (
              <>
                <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />
                <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.sectionTitleRow}>
                    <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                      <View
                        style={[
                          styles.sectionIconBox,
                          { backgroundColor: isDark ? 'rgba(236, 72, 153, 0.15)' : '#FDF2F8' },
                        ]}
                      >
                        <Paperclip color={isDark ? '#F472B6' : '#DB2777'} size={14} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <AppText style={styles.sectionHeaderTitle} variant="bodyStrong">
                          Tài liệu chứng minh ({supportingDocuments.length})
                        </AppText>
                        <AppText color="mutedForeground" style={styles.sectionHeaderSubtitle} variant="caption">
                          Đã đính kèm theo hồ sơ vay
                        </AppText>
                      </View>
                    </View>
                  </View>

                  <View style={[styles.solidHairline, { backgroundColor: solidDividerColor }]} />

                  <View style={{ gap: 6 }}>
                    {supportingDocuments.map((doc, idx) => {
                      const status = doc.status ?? 'PENDING';
                      const isFailed = status === 'FAILED';
                      const isPending = status === 'PENDING';
                      const statusColor =
                        status === 'UPLOADED'
                          ? modernBankingColors.success
                          : status === 'FAILED'
                            ? theme.destructive
                            : theme.mutedForeground;
                      const statusLabel =
                        status === 'UPLOADED'
                          ? t('finance.loanPreview.supportingDocumentsUploaded')
                          : status === 'UPLOADING'
                            ? t('finance.loanPreview.supportingDocumentsUploading')
                            : status === 'FAILED'
                              ? t('finance.loanPreview.supportingDocumentsFailed')
                              : t('finance.loanPreview.supportingDocumentsPending');
                      return (
                        <View
                          key={doc.localId || idx}
                          style={[
                            styles.docRow,
                            {
                              backgroundColor: theme.input,
                              borderColor: isFailed ? theme.destructive : theme.border,
                            },
                          ]}
                        >
                          {status === 'UPLOADING' ? (
                            <ActivityIndicator color={theme.primary} size="small" />
                          ) : status === 'UPLOADED' ? (
                            <CheckCircle2 color={statusColor} size={15} />
                          ) : (
                            <CircleAlert color={statusColor} size={15} />
                          )}
                          <View style={{ flex: 1, gap: 2 }}>
                            <AppText numberOfLines={1} style={{ color: theme.foreground, fontSize: 13 }}>
                              {doc.name || 'Tài liệu ' + (idx + 1)}
                            </AppText>
                            <AppText style={{ color: statusColor, fontSize: 13, fontWeight: '600' }}>
                              {statusLabel}
                            </AppText>
                            {doc.error ? (
                              <AppText color="mutedForeground" numberOfLines={2} style={{ fontSize: 13 }}>
                                {doc.error}
                              </AppText>
                            ) : null}
                          </View>
                          {isFailed ? (
                            <TouchableOpacity
                              accessibilityRole="button"
                              disabled={submitting}
                              onPress={() => void retrySingleDocument(doc.localId)}
                              style={[styles.documentAction, { borderColor: theme.primary }]}
                            >
                              <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '700' }}>
                                {t('finance.loanPreview.supportingDocumentsRetry')}
                              </AppText>
                            </TouchableOpacity>
                          ) : null}
                          {isPending || isFailed ? (
                            <TouchableOpacity
                              accessibilityRole="button"
                              disabled={submitting}
                              onPress={() => removeSupportingDocument(doc.localId)}
                              style={[styles.documentAction, { borderColor: theme.border }]}
                            >
                              <AppText color="mutedForeground" style={{ fontSize: 13, fontWeight: '700' }}>
                                {t('finance.loanPreview.supportingDocumentsRemove')}
                              </AppText>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                </View>
              </>
            ) : null}

            {/* Phân vùng: Nét đứt trước Disclaimer */}
            <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

            {/* Flat Disclaimer Box */}
            <View
              style={[
                styles.disclaimerBox,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : modernBankingColors.surfaceSecondary,
                  borderColor: theme.border,
                },
              ]}
            >
              <Info color={theme.mutedForeground} size={14} style={{ marginTop: 1 }} />
              <AppText color="mutedForeground" style={styles.disclaimerText}>
                {t('finance.loanPreview.repaymentPreviewDisclaimer')}
              </AppText>
            </View>
          </View>
        ) : (
          /* ================= TAB 2: LỊCH TRẢ NỢ CHI TIẾT ================= */
          <View style={styles.tabContentBlock}>
            {/* Header section của Tab Lịch trả nợ */}
            <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.sectionTitleRow}>
                <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                  <View
                    style={[
                      styles.sectionIconBox,
                      { backgroundColor: isDark ? 'rgba(168, 85, 247, 0.15)' : '#FAF5FF' },
                    ]}
                  >
                    <Calendar color={isDark ? '#C084FC' : '#9333EA'} size={14} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.sectionHeaderTitle} variant="bodyStrong">
                      Kế hoạch trả nợ ({preview.numberOfRepayments} kỳ)
                    </AppText>
                    <AppText color="mutedForeground" style={styles.sectionHeaderSubtitle} variant="caption">
                      Chi tiết ngày đến hạn và phân bổ gốc - lãi từng kỳ
                    </AppText>
                  </View>
                </View>
                <View
                  style={[
                    styles.tagBadge,
                    { backgroundColor: isDark ? 'rgba(168, 85, 247, 0.2)' : '#F3E8FF' },
                  ]}
                >
                  <AppText style={{ color: isDark ? '#D8B4FE' : '#7E22CE', fontSize: 13, fontWeight: '700' }}>
                    {preview.installments && preview.installments.length > 10 && !isScheduleExpanded
                      ? `10 / ${preview.numberOfRepayments} kỳ`
                      : `${preview.numberOfRepayments} kỳ`}
                  </AppText>
                </View>
              </View>

              {/* Đường nét đậm phân cách dưới tiêu đề */}
              <View style={[styles.solidHairline, { backgroundColor: solidDividerColor }]} />

              {/* Table Column Headers */}
              <View
                style={[
                  styles.tableHeaderRow,
                  {
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : modernBankingColors.surfaceSecondary,
                    borderBottomColor: solidDividerColor,
                  },
                ]}
              >
                <AppText color="mutedForeground" numberOfLines={1} style={[styles.tableColHeader, { width: 24, textAlign: 'center' }]}>
                  KỲ
                </AppText>
                <AppText color="mutedForeground" numberOfLines={1} style={[styles.tableColHeader, { width: 66 }]}>
                  HẠN TRẢ
                </AppText>
                <AppText color="mutedForeground" numberOfLines={1} style={[styles.tableColHeader, { flex: 1, textAlign: 'right' }]}>
                  GỐC
                </AppText>
                <AppText color="mutedForeground" numberOfLines={1} style={[styles.tableColHeader, { flex: 1, textAlign: 'right' }]}>
                  LÃI
                </AppText>
                <AppText color="mutedForeground" numberOfLines={1} style={[styles.tableColHeader, { flex: 1.15, textAlign: 'right' }]}>
                  TỔNG KỲ
                </AppText>
              </View>

              {/* Table Rows (Thu gọn còn 10 kỳ đầu, có nút Xem thêm nếu > 10) */}
              {(() => {
                const allInstallments = preview.installments || [];
                const hasMany = allInstallments.length > 10;
                const displayedInstallments = !isScheduleExpanded && hasMany
                  ? allInstallments.slice(0, 10)
                  : allInstallments;
                const remainingCount = allInstallments.length - 10;

                return (
                  <>
                    {displayedInstallments.map((inst, idx) => (
                      <View key={inst.installmentNumber || idx}>
                        <View style={styles.tableRow}>
                          <View style={{ width: 24, alignItems: 'center' }}>
                            <View
                              style={[
                                styles.periodPill,
                                {
                                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.07)' : modernBankingColors.surfaceSecondary,
                                },
                              ]}
                            >
                              <AppText
                                numberOfLines={1}
                                style={{
                                  color: theme.foreground,
                                  fontSize: 13,
                                  fontWeight: '700',
                                }}
                              >
                                {inst.installmentNumber}
                              </AppText>
                            </View>
                          </View>

                          <AppText color="mutedForeground" numberOfLines={1} style={[styles.tableCell, { width: 66, fontSize: 13 }]}>
                            {formatLocaleDate(inst.dueDate, locale)}
                          </AppText>

                          <AppText numberOfLines={1} style={[styles.tableCell, { flex: 1, textAlign: 'right', color: theme.foreground }]}>
                            {formatVnd(inst.principal, locale)}
                          </AppText>

                          <AppText numberOfLines={1} style={[styles.tableCell, { flex: 1, textAlign: 'right', color: modernBankingColors.warning }]}>
                            {formatVnd(inst.interest, locale)}
                          </AppText>

                          <AppText
                            numberOfLines={1}
                            style={[
                              styles.tableCell,
                              {
                                color: theme.foreground,
                                flex: 1.15,
                                fontWeight: '700',
                                textAlign: 'right',
                              },
                            ]}
                          >
                            {formatVnd(inst.total, locale)}
                          </AppText>
                        </View>

                        {idx < displayedInstallments.length - 1 && (
                          <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />
                        )}
                      </View>
                    ))}

                    {/* Nút thu gọn / mở rộng nếu > 10 kỳ */}
                    {hasMany ? (
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => setIsScheduleExpanded((prev) => !prev)}
                        style={[
                          styles.expandCollapseButton,
                          {
                            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : modernBankingColors.surfaceSecondary,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '700' }}>
                          {isScheduleExpanded
                            ? 'Thu gọn danh sách (chỉ xem 10 kỳ đầu)'
                            : `Xem thêm ${remainingCount} kỳ còn lại`}
                        </AppText>
                        {isScheduleExpanded ? (
                          <ChevronUp color={theme.primary} size={13} strokeWidth={2.2} />
                        ) : (
                          <ChevronDown color={theme.primary} size={13} strokeWidth={2.2} />
                        )}
                      </TouchableOpacity>
                    ) : null}
                  </>
                );
              })()}

              {/* Summary Total Row */}
              <View
                style={[
                  styles.tableSummaryRow,
                  {
                    backgroundColor: isDark ? 'rgba(240, 167, 56, 0.1)' : modernBankingColors.warningBackground,
                    borderTopColor: solidDividerColor,
                  },
                ]}
              >
                <AppText numberOfLines={1} style={[styles.tableSummaryText, { width: 90, color: theme.foreground, fontSize: 13 }]}>
                  TỔNG CỘNG
                </AppText>
                <AppText numberOfLines={1} style={[styles.tableSummaryText, { flex: 1, textAlign: 'right', color: theme.foreground }]}>
                  {formatVnd(preview.principal, locale)}
                </AppText>
                <AppText numberOfLines={1} style={[styles.tableSummaryText, { flex: 1, textAlign: 'right', color: modernBankingColors.warning }]}>
                  {formatVnd(preview.totalInterest, locale)}
                </AppText>
                <AppText numberOfLines={1} style={[styles.tableSummaryText, { flex: 1.15, textAlign: 'right', color: theme.primary, fontWeight: '800' }]}>
                  {formatVnd(preview.totalRepayment, locale)}
                </AppText>
              </View>
            </View>

            {/* Phân vùng: Nét đứt trước Disclaimer */}
            <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

            {/* Disclaimer Box */}
            <View
              style={[
                styles.disclaimerBox,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : modernBankingColors.surfaceSecondary,
                  borderColor: theme.border,
                },
              ]}
            >
              <Info color={theme.mutedForeground} size={14} style={{ marginTop: 1 }} />
              <AppText color="mutedForeground" style={styles.disclaimerText}>
                {t('finance.loanPreview.repaymentPreviewDisclaimer')}
              </AppText>
            </View>
          </View>
        )}

        {/* Phân vùng: Nét đứt trước khối nút thao tác */}
        <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

        {/* Thông báo lỗi nếu có */}
        {submitError ? (
          <View
            style={[
              styles.flatAlert,
              {
                backgroundColor: `${theme.destructive}12`,
                borderColor: `${theme.destructive}35`,
                marginBottom: 8,
              },
            ]}
          >
            <CircleAlert color={theme.destructive} size={15} />
            <AppText style={{ color: theme.destructive, flex: 1, fontSize: 13 }} variant="body">
              {submitError}
            </AppText>
          </View>
        ) : null}

        {/* Khối nút thao tác nằm trong nội dung cuộn */}
        <View style={styles.actionButtonsContainer}>
          {activeTab === 'overview' ? (
            <View style={{ gap: 8 }}>
              {/* Primary Action Button: Xem lịch trả nợ */}
              <TouchableOpacity
                accessibilityLabel="Xem chi tiết lịch trả nợ"
                accessibilityRole="button"
                onPress={() => setActiveTab('schedule')}
                style={[
                  styles.flatSubmitButton,
                  {
                    backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : modernBankingColors.surfaceSecondary,
                    borderColor: theme.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <Calendar color={theme.foreground} size={15} strokeWidth={2.2} />
                <AppText style={{ color: theme.foreground, fontSize: 14, fontWeight: '700' }}>
                  Xem chi tiết lịch trả nợ ({preview.numberOfRepayments} kỳ)
                </AppText>
                <ArrowRight color={theme.foreground} size={14} strokeWidth={2.2} />
              </TouchableOpacity>

              {/* Direct Proceed Button: Tiếp tục nộp hồ sơ */}
              <TouchableOpacity
                accessibilityLabel={supportingDocuments.some((document) => document.status === 'FAILED') ? t('finance.loanPreview.supportingDocumentsRetry') : t('finance.loanPreview.reviewApplication')}
                accessibilityRole="button"
                disabled={submitting}
                onPress={supportingDocuments.some((document) => document.status === 'FAILED') ? retrySupportingDocuments : handleSubmit}
                style={[
                  styles.flatSubmitButton,
                  {
                    backgroundColor: theme.primary,
                    opacity: submitting ? 0.7 : 1,
                  },
                ]}
              >
                {submitting ? (
                  <ActivityIndicator color={theme.primaryForeground} size="small" />
                ) : (
                  <>
                    <AppText style={{ color: theme.primaryForeground, fontSize: 14, fontWeight: '700' }}>
                      {supportingDocuments.some((document) => document.status === 'FAILED')
                        ? t('finance.loanPreview.supportingDocumentsRetry')
                        : t('finance.loanPreview.reviewApplication')}
                    </AppText>
                    <ArrowRight color={theme.primaryForeground} size={15} strokeWidth={2.2} />
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            /* When on Schedule tab */
            <TouchableOpacity
              accessibilityLabel={supportingDocuments.some((document) => document.status === 'FAILED') ? t('finance.loanPreview.supportingDocumentsRetry') : t('finance.loanPreview.reviewApplication')}
              accessibilityRole="button"
              disabled={submitting}
              onPress={supportingDocuments.some((document) => document.status === 'FAILED') ? retrySupportingDocuments : handleSubmit}
              style={[
                styles.flatSubmitButton,
                {
                  backgroundColor: theme.primary,
                  opacity: submitting ? 0.7 : 1,
                },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color={theme.primaryForeground} size="small" />
              ) : (
                <>
                  <AppText style={{ color: theme.primaryForeground, fontSize: 14, fontWeight: '700' }}>
                    {supportingDocuments.some((document) => document.status === 'FAILED')
                      ? t('finance.loanPreview.supportingDocumentsRetry')
                      : 'Xác nhận dự toán & Xem hồ sơ vay'}
                  </AppText>
                  <ArrowRight color={theme.primaryForeground} size={15} strokeWidth={2.2} />
                </>
              )}
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // Segmented Tab Switcher
  tabBarContainer: {
    borderBottomWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  tabBarShell: {
    borderRadius: 10,
    flexDirection: 'row',
    gap: 6,
    padding: 4,
  },
  tabItem: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
    flex: 1,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  tabItemActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  tabText: {
    fontSize: 14,
  },

  // Main scroll content
  scrollContent: {
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  tabContentBlock: {
    gap: 2,
    width: '100%',
  },

  // Hero KPI Banner (Flat)
  heroBanner: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
  },
  heroBannerTop: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  heroIconBox: {
    alignItems: 'center',
    borderRadius: 8,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  heroLabel: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  heroAmount: {
    fontSize: 18,
    fontWeight: '800',
  },
  heroDivider: {
    height: 1,
    marginVertical: 10,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  kpiBox: {
    borderRadius: 7,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 6,
    width: '48.8%',
  },
  kpiLabel: {
    color: modernBankingColors.textMuted,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  kpiValue: {
    fontSize: 14,
    fontWeight: '700',
  },

  // Section Dividers (Lines)
  sectionDivider: {
    borderBottomWidth: 1.2,
    borderStyle: 'dashed',
    marginVertical: 10,
  },
  solidHairline: {
    height: 1.2,
    marginBottom: 10,
    marginTop: 8,
    width: '100%',
  },

  // Section Blocks
  sectionBlock: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 8,
    gap: 0,
  },
  sectionTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sectionIconBox: {
    alignItems: 'center',
    borderRadius: 6,
    height: 26,
    justifyContent: 'center',
    width: 26,
  },
  sectionHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  sectionHeaderSubtitle: {
    fontSize: 13,
    marginTop: 1,
  },
  tagBadge: {
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },

  // Detail Key-Value Rows (Flat)
  detailRowsWrapper: {
    gap: 0,
  },
  flatRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 30,
    paddingVertical: 5.5,
  },
  rowLabelGroup: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 7,
    marginRight: 8,
  },
  rowLabelText: {
    fontSize: 13,
  },
  rowValueText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'right',
  },
  rowValueHighlight: {
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'right',
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
  },

  // Document list
  docRow: {
    alignItems: 'center',
    borderRadius: 7,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 36,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  documentAction: {
    borderRadius: 5,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },

  // Disclaimer box
  disclaimerBox: {
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    padding: 10,
  },
  disclaimerText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },

  // Installment Table (Flat)
  tableHeaderRow: {
    borderRadius: 6,
    borderBottomWidth: 1,
    flexDirection: 'row',
    paddingHorizontal: 2,
    paddingVertical: 7,
  },
  tableColHeader: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  tableRow: {
    alignItems: 'center',
    flexDirection: 'row',
    paddingHorizontal: 2,
    paddingVertical: 7,
  },
  periodPill: {
    alignItems: 'center',
    borderRadius: 4,
    height: 18,
    justifyContent: 'center',
    minWidth: 18,
    paddingHorizontal: 2,
  },
  tableCell: {
    fontSize: 13,
  },
  tableSummaryRow: {
    alignItems: 'center',
    borderRadius: 6,
    borderTopWidth: 1,
    flexDirection: 'row',
    marginTop: 4,
    paddingHorizontal: 2,
    paddingVertical: 7.5,
  },
  tableSummaryText: {
    fontSize: 13,
    fontWeight: '700',
  },
  expandCollapseButton: {
    alignItems: 'center',
    borderRadius: 7,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    marginVertical: 6,
    minHeight: 34,
    paddingHorizontal: 12,
  },

  // Bottom action buttons
  actionButtonsContainer: {
    marginTop: 2,
    width: '100%',
  },
  flatAlert: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  flatSubmitButton: {
    alignItems: 'center',
    borderRadius: 10,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 12,
  },
});
