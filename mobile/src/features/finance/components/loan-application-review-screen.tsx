import { modernBankingColors } from '@/theme/tokens';
import * as WebBrowser from 'expo-web-browser';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, Check, CheckCircle2, CircleAlert, ExternalLink, FileText, Landmark, Paperclip, PenTool, RotateCcw, ShieldCheck, UserRound, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { ErrorState, LoadingState } from '@/components/finance/finance-ui';
import { ConsentCheckbox } from '@/features/ekyc/components/ekyc-ui';
import {
  apiErrorMessage,
  financeApi,
  type ApiLoanApplicationContract,
  type ApiSmartCaConnection,
  type ApiSmartCaCredential,
  type ApiSmartCaSigningTransaction,
  type LoanApplicationSignatureMethod,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { LoanSignaturePad, type LoanSignaturePadHandle } from '@/features/finance/components/loan-signature-pad';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

function fillTemplate(template: string, value: string | number) {
  return template.replace('{{version}}', String(value)).replace('{{date}}', String(value));
}

const SMART_CA_TERMINAL_STATUSES = new Set<ApiSmartCaSigningTransaction['status']>([
  'SIGNED',
  'FAILED',
  'CANCELLED',
  'EXPIRED',
]);

function smartCaTransactionIdentifier(transaction: ApiSmartCaSigningTransaction): string | undefined {
  const legacyId = (transaction as ApiSmartCaSigningTransaction & { id?: unknown }).id;
  return [
    transaction.transactionId,
    legacyId,
    transaction.refTranId,
    transaction.providerTransactionId,
  ].find(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );
}

function smartCaTransactionReference(transaction: ApiSmartCaSigningTransaction): string | undefined {
  return [transaction.refTranId, transaction.providerTransactionId, smartCaTransactionIdentifier(transaction)].find(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );
}

export function LoanApplicationReviewScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale, t } = useI18n();
  const insets = useSafeAreaInsets();
  const { loanId } = useLocalSearchParams<{ loanId?: string }>();

  // Distinct divider colors matching flat design language
  const solidDividerColor = isDark ? 'rgba(255, 255, 255, 0.18)' : modernBankingColors.border;
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.22)' : modernBankingColors.border;
  const rowDividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.border;

  const [consentAccepted, setConsentAccepted] = useState(false);
  const [actionError, setActionError] = useState<string>();
  const [actionInProgress, setActionInProgress] = useState(false);
  const [signedContract, setSignedContract] = useState<ApiLoanApplicationContract>();
  const [signatureMethod, setSignatureMethod] = useState<LoanApplicationSignatureMethod>('HANDWRITTEN');
  const [signModalVisible, setSignModalVisible] = useState(false);
  const [smartCaTransaction, setSmartCaTransaction] = useState<ApiSmartCaSigningTransaction>();
  const [smartCaConnection, setSmartCaConnection] = useState<ApiSmartCaConnection>();
  const [smartCaCredentials, setSmartCaCredentials] = useState<ApiSmartCaCredential[]>([]);
  const [selectedCredentialId, setSelectedCredentialId] = useState<string>();
  // const [smartCaCitizenId, setSmartCaCitizenId] = useState('');
  // const [smartCaReadiness, setSmartCaReadiness] = useState<string>();
  const signaturePadRef = useRef<LoanSignaturePadHandle>(null);
  const actionLockRef = useRef(false);
  const smartCaPollLockRef = useRef(false);

  const resource = useFinanceResource(
    useCallback(() => {
      if (!loanId) return Promise.reject(new Error('Missing loan ID'));
      return financeApi.loanApplicationReview(loanId);
    }, [loanId]),
  );
  const supportingDocumentsResource = useFinanceResource(
    useCallback(() => {
      if (!loanId) return Promise.resolve([]);
      return financeApi.supportingDocuments(loanId);
    }, [loanId]),
  );

  const review = resource.data;
  const contract = signedContract ?? review?.contract;
  const isSigned = contract?.status === 'ACTIVE';

  const handleSignatureCommitted = useCallback(async () => {
    if (!review) return;
    Alert.alert(
      t('finance.loanApplicationReview.submittedTitle'),
      t('finance.loanApplicationReview.submittedMessage'),
      [{ onPress: () => router.replace('/(app)/(tabs)/loans'), text: t('finance.loanApplicationReview.done') }],
    );
  }, [review, router, t]);

  const formatDateTime = (value: string | null | undefined) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US');
  };

  const viewContract = () => {
    if (!loanId || !contract?.documentUrl) {
      setActionError(t('finance.loanApplicationReview.documentUnavailable'));
      return;
    }
    setActionError(undefined);
    router.push({
      params: { loanId },
      pathname: '/(app)/loans/contract-viewer',
    });
  };

  const sign = useCallback(async (input: {
    signatureMethod: LoanApplicationSignatureMethod;
    transactionId?: string;
    providerTransactionId?: string;
    signatureData?: string;
  }) => {
    if (!loanId || !contract || !consentAccepted || actionLockRef.current) return;
    actionLockRef.current = true;
    setActionInProgress(true);
    setActionError(undefined);
    try {
      const signed = await financeApi.signLoanApplicationContract(loanId, contract.id, {
        consentAccepted: true,
        ...input,
      });
      setSignedContract(signed);
      setSignModalVisible(false);
      setSmartCaTransaction(undefined);
      await handleSignatureCommitted();
    } catch (reason) {
      setActionError(apiErrorMessage(reason));
    } finally {
      actionLockRef.current = false;
      setActionInProgress(false);
    }
  }, [consentAccepted, contract, handleSignatureCommitted, loanId]);

  const loadSmartCaConnection = useCallback(async () => {
    const connection = await financeApi.smartCaConnection();
    setSmartCaConnection(connection);
    return connection;
  }, []);

  const completeSmartCaSignature = useCallback(async (transaction: ApiSmartCaSigningTransaction) => {
    if (transaction.status !== 'SIGNED') return;
    const transactionId = smartCaTransactionIdentifier(transaction);
    if (!transactionId) {
      setActionError(t('finance.loanApplicationReview.smartCaInvalidResponse'));
      return;
    }
    await sign({
      providerTransactionId: transaction.providerTransactionId ?? undefined,
      signatureMethod: 'SMART_CA',
      transactionId,
    });
  }, [sign, t]);

  const refreshSmartCaTransaction = useCallback(async () => {
    if (!loanId || !smartCaTransaction || smartCaPollLockRef.current || actionLockRef.current) return;
    const transactionId = smartCaTransactionIdentifier(smartCaTransaction);
    if (!transactionId) {
      setActionError(t('finance.loanApplicationReview.smartCaInvalidResponse'));
      return;
    }
    smartCaPollLockRef.current = true;
    try {
      const refreshed = await financeApi.getSmartCaSigningTransaction(loanId, transactionId);
      setSmartCaTransaction(refreshed);
      if (refreshed.status === 'SIGNED') await completeSmartCaSignature(refreshed);
    } catch (reason) {
      setActionError(apiErrorMessage(reason));
      void loadSmartCaConnection().catch(() => undefined);
    } finally {
      smartCaPollLockRef.current = false;
    }
  }, [completeSmartCaSignature, loadSmartCaConnection, loanId, smartCaTransaction, t]);

  const initializeSmartCa = async (credentialId?: string) => {
    if (!loanId || !contract || actionLockRef.current) return;
    let signedTransaction: ApiSmartCaSigningTransaction | undefined;
    actionLockRef.current = true;
    setActionInProgress(true);
    setActionError(undefined);
    try {
      const connection = await loadSmartCaConnection();
      if (!connection.connected || connection.status !== 'ACTIVE') return;
      const current = await financeApi.getCurrentSmartCaSigningTransaction(loanId);
      if (current) {
        setSmartCaTransaction(current);
        if (current.status === 'SIGNED') signedTransaction = current;
        return;
      }
      const credentials = await financeApi.smartCaCredentials();
      setSmartCaCredentials(credentials);
      const resolvedCredentialId = credentialId ?? selectedCredentialId ?? connection.defaultCredentialId ?? undefined;
      if (!resolvedCredentialId && credentials.length !== 1) return;
      const selected = resolvedCredentialId ?? credentials[0]?.credentialId;
      setSelectedCredentialId(selected);
      const transaction = await financeApi.createSmartCaSigningTransaction(loanId, contract.id, selected);
      setSmartCaTransaction(transaction);
    } catch (reason) {
      setActionError(apiErrorMessage(reason));
    } finally {
      actionLockRef.current = false;
      setActionInProgress(false);
      if (signedTransaction) void completeSmartCaSignature(signedTransaction);
    }
  };

  const linkSmartCa = async () => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setActionInProgress(true);
    setActionError(undefined);
    try {
      const authorization = await financeApi.startSmartCaAuthorization();
      await WebBrowser.openBrowserAsync(authorization.authorizationUrl);

      // Retry loading connection up to 4 times (800ms intervals) in case backend is finalizing OAuth token exchange
      let connection = await loadSmartCaConnection();
      if (!connection.connected) {
        for (let i = 0; i < 4; i++) {
          await new Promise((resolve) => setTimeout(resolve, 800));
          connection = await loadSmartCaConnection();
          if (connection.connected) break;
        }
      }

      if (!connection.connected) {
        setActionError(t('finance.loanApplicationReview.smartCaLinkIncomplete'));
        return;
      }
      setActionError(undefined);
      actionLockRef.current = false;
      setActionInProgress(false);
      await initializeSmartCa();
    } catch (reason) {
      setActionError(apiErrorMessage(reason));
    } finally {
      actionLockRef.current = false;
      setActionInProgress(false);
    }
  };

  const retrySmartCa = () => {
    setSmartCaTransaction(undefined);
    setActionError(undefined);
    void initializeSmartCa(selectedCredentialId);
  };

  const handleSelectMethod = (method: LoanApplicationSignatureMethod) => {
    setSignatureMethod(method);
    setActionError(undefined);
    if (method === 'HANDWRITTEN') {
      signaturePadRef.current?.clear();
    }
  };

  useEffect(() => {
    if (!signModalVisible || signatureMethod !== 'SMART_CA') return;

    if (smartCaTransaction && !SMART_CA_TERMINAL_STATUSES.has(smartCaTransaction.status)) {
      const interval = setInterval(() => {
        if (AppState.currentState === 'active') void refreshSmartCaTransaction();
      }, 5_000);
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') void refreshSmartCaTransaction();
      });
      return () => {
        clearInterval(interval);
        subscription.remove();
      };
    }

    if (!smartCaTransaction) {
      const subscription = AppState.addEventListener('change', async (state) => {
        if (state === 'active' && !actionLockRef.current) {
          try {
            const conn = await loadSmartCaConnection();
            if (conn.connected && conn.status === 'ACTIVE') {
              setActionError(undefined);
              void initializeSmartCa();
            }
          } catch {
            // ignore background error
          }
        }
      });
      return () => {
        subscription.remove();
      };
    }
  }, [
    initializeSmartCa,
    loadSmartCaConnection,
    refreshSmartCaTransaction,
    signModalVisible,
    signatureMethod,
    smartCaTransaction,
  ]);

  const beginSelectedSignature = () => {
    if (!review || !contract || !consentAccepted) return;
    setActionError(undefined);
    setSignModalVisible(true);
    if (signatureMethod === 'HANDWRITTEN') {
      signaturePadRef.current?.clear();
    } else if (signatureMethod === 'SMART_CA' && !smartCaTransaction) {
      void initializeSmartCa();
    }
  };

  const confirmHandwrittenSignature = async () => {
    if (!signaturePadRef.current?.hasSignature()) {
      setActionError(t('finance.loanApplicationReview.signatureRequired'));
      return;
    }
    try {
      const signatureData = await signaturePadRef.current.capture();
      await sign({ signatureData, signatureMethod: 'HANDWRITTEN' });
    } catch (reason) {
      setActionError(
        reason instanceof Error && reason.message === 'SIGNATURE_CAPTURE_FAILED'
          ? t('finance.loanApplicationReview.signatureCaptureFailed')
          : apiErrorMessage(reason),
      );
    }
  };

  const confirmSmartCaSignature = async () => {
    if (!loanId || !smartCaTransaction || actionLockRef.current) return;
    const transactionId = smartCaTransactionIdentifier(smartCaTransaction);
    if (!transactionId) {
      setActionError(t('finance.loanApplicationReview.smartCaInvalidResponse'));
      return;
    }
    actionLockRef.current = true;
    setActionError(undefined);
    setActionInProgress(true);
    try {
      const confirmed = await financeApi.confirmSmartCaSigningTransaction(loanId, transactionId);
      setSmartCaTransaction(confirmed);
      if (confirmed.status !== 'SIGNED') {
        setActionError(`VNPT SmartCA: ${confirmed.status}. Hãy xác nhận trên ứng dụng SmartCA Demo rồi kiểm tra lại.`);
        return;
      }
      const refreshed = await financeApi.loanApplicationReview(loanId);
      setSignedContract(refreshed.contract);
      setSignModalVisible(false);
      await handleSignatureCommitted();
    } catch (reason) {
      setActionError(apiErrorMessage(reason));
    } finally {
      actionLockRef.current = false;
      setActionInProgress(false);
    }
  };

  // const checkSmartCaCertificate = async () => {
  //   if (!loanId || actionLockRef.current) return;
  //   actionLockRef.current = true;
  //   setActionInProgress(true);
  //   setActionError(undefined);
  //   try {
  //     const result = await financeApi.checkSmartCaCertificate(loanId, smartCaCitizenId.trim());
  //     setSmartCaCitizenId('');
  //     setSmartCaReadiness(result.available
  //       ? `Đã tìm thấy chứng thư. Chưa thể hoàn tất ký PDF: ${result.blocker}.`
  //       : 'Chưa có chứng thư SmartCA. Hãy kích hoạt tài khoản và chứng thư trên SmartCA Demo.');
  //   } catch (reason) {
  //     setActionError(apiErrorMessage(reason));
  //   } finally {
  //     actionLockRef.current = false;
  //     setActionInProgress(false);
  //   }
  // };

  if (resource.loading) {
    return (
      <View style={{ backgroundColor: theme.background, flex: 1 }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => router.back()}
          subtitle={t('finance.loanApplicationReview.subtitle')}
          title={t('finance.loanApplicationReview.title')}
        />
        <LoadingState />
      </View>
    );
  }

  if (resource.error || !review || !contract) {
    return (
      <View style={{ backgroundColor: theme.background, flex: 1 }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => router.back()}
          subtitle={t('finance.loanApplicationReview.subtitle')}
          title={t('finance.loanApplicationReview.title')}
        />
        <ErrorState
          message={resource.error ? apiErrorMessage(resource.error) : t('finance.loanApplicationReview.documentUnavailable')}
          onRetry={resource.reload}
        />
      </View>
    );
  }

  return (
    <View style={{ backgroundColor: theme.background, flex: 1 }}>
      <StatusBar style="light" />

      {/* Header */}
      <GradientHeader
        onBack={() => router.back()}
        subtitle={t('finance.loanApplicationReview.subtitle')}
        title={t('finance.loanApplicationReview.title')}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.mainBlock}>
          {/* Hero KPI Status Banner (Flat) */}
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
                <Landmark color={theme.primary} size={18} strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={styles.heroLabel} variant="caption">
                  KHOẢN VAY ĐĂNG KÝ
                </AppText>
                <AppText style={[styles.heroAmount, { color: theme.primary }]} variant="title">
                  {formatVnd(review.loan.amount, locale)}
                </AppText>
              </View>
              <View
                style={[
                  styles.tagBadge,
                  {
                    backgroundColor: isSigned
                      ? isDark
                        ? 'rgba(16, 185, 129, 0.22)'
                        : '#DCFCE7'
                      : isDark
                        ? 'rgba(240, 167, 56, 0.25)'
                        : '#FDE68A',
                  },
                ]}
              >
                <AppText
                  style={{
                    color: isSigned ? modernBankingColors.success : theme.primary,
                    fontSize: 13,
                    fontWeight: '700',
                  }}
                >
                  {isSigned ? 'Đã ký hợp đồng' : 'Chờ người vay ký'}
                </AppText>
              </View>
            </View>

            <View
              style={[
                styles.heroDivider,
                { backgroundColor: isDark ? 'rgba(240, 167, 56, 0.2)' : 'rgba(217, 119, 6, 0.18)' },
              ]}
            />

            <View style={styles.kpiRow}>
              <View style={styles.kpiCol}>
                <AppText style={styles.kpiColLabel}>KỲ HẠN</AppText>
                <AppText style={[styles.kpiColVal, { color: theme.foreground }]}>
                  {review.loan.termMonths} tháng
                </AppText>
              </View>
              <View style={styles.kpiCol}>
                <AppText style={styles.kpiColLabel}>LÃI SUẤT NĂM</AppText>
                <AppText style={[styles.kpiColVal, { color: theme.foreground }]}>
                  {review.loan.annualInterestRate}% / năm
                </AppText>
              </View>
              <View style={styles.kpiCol}>
                <AppText style={styles.kpiColLabel}>NGƯỜI ĐỨNG TÊN</AppText>
                <AppText numberOfLines={1} style={[styles.kpiColVal, { color: theme.foreground }]}>
                  {review.borrower.fullName || '—'}
                </AppText>
              </View>
            </View>
          </View>

          {/* Phân vùng: Nét đứt sau Hero Banner */}
          <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

          {/* SECTION 1: Thông tin người vay (Flat) */}
          <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionTitleRow}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                <View
                  style={[
                    styles.sectionIconBox,
                    { backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight },
                  ]}
                >
                  <UserRound color={isDark ? '#60A5FA' : modernBankingColors.primary} size={14} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.sectionHeaderTitle} variant="bodyStrong">
                    {t('finance.loanApplicationReview.borrowerInformation')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.sectionHeaderSubtitle} variant="caption">
                    Dữ liệu người đứng tên đề nghị vay vốn
                  </AppText>
                </View>
              </View>
            </View>

            {/* Đường nét đậm phân cách dưới tiêu đề */}
            <View style={[styles.solidHairline, { backgroundColor: solidDividerColor }]} />

            {/* Rows */}
            <View style={styles.detailRowsWrapper}>
              <View style={styles.flatRow}>
                <AppText color="mutedForeground" style={styles.rowLabelText}>
                  {t('finance.loanApplicationReview.fullName')}
                </AppText>
                <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                  {review.borrower.fullName || '—'}
                </AppText>
              </View>
              <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

              <View style={styles.flatRow}>
                <AppText color="mutedForeground" style={styles.rowLabelText}>
                  {t('finance.loanApplicationReview.citizenId')}
                </AppText>
                <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                  {review.borrower.citizenIdMasked || '—'}
                </AppText>
              </View>
              <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

              <View style={styles.flatRow}>
                <AppText color="mutedForeground" style={styles.rowLabelText}>
                  {t('finance.loanApplicationReview.phoneNumber')}
                </AppText>
                <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                  {review.borrower.phoneNumber || '—'}
                </AppText>
              </View>
            </View>
          </View>

          {/* Phân vùng: Nét đứt giữa Section 1 và 2 */}
          <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

          {/* SECTION 2: Thông tin khoản vay (Flat) */}
          <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionTitleRow}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                <View
                  style={[
                    styles.sectionIconBox,
                    { backgroundColor: isDark ? 'rgba(240, 167, 56, 0.18)' : modernBankingColors.warningBackground },
                  ]}
                >
                  <Landmark color={theme.primary} size={14} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.sectionHeaderTitle} variant="bodyStrong">
                    {t('finance.loanApplicationReview.loanInformation')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.sectionHeaderSubtitle} variant="caption">
                    Chi tiết số tiền và điều khoản đăng ký
                  </AppText>
                </View>
              </View>
            </View>

            {/* Đường nét đậm phân cách dưới tiêu đề */}
            <View style={[styles.solidHairline, { backgroundColor: solidDividerColor }]} />

            {/* Rows */}
            <View style={styles.detailRowsWrapper}>
              <View style={styles.flatRow}>
                <AppText color="mutedForeground" style={styles.rowLabelText}>
                  {t('finance.loanApplicationReview.amount')}
                </AppText>
                <AppText style={[styles.rowValueText, { color: theme.foreground, fontWeight: '700' }]}>
                  {formatVnd(review.loan.amount, locale)}
                </AppText>
              </View>
              <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

              {/* Mục đích vay: multi-line display để không bao giờ bị cắt thành "Mục ... " */}
              <View style={styles.flatRowStacked}>
                <AppText color="mutedForeground" style={styles.rowLabelText}>
                  {t('finance.loanApplicationReview.purpose')}
                </AppText>
                <AppText style={[styles.rowValueMultiLine, { color: theme.foreground }]}>
                  {review.loan.purpose || '—'}
                </AppText>
              </View>
              <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

              <View style={styles.flatRow}>
                <AppText color="mutedForeground" style={styles.rowLabelText}>
                  {t('finance.loanApplicationReview.term')}
                </AppText>
                <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                  {review.loan.termMonths} {t('finance.loanPreview.months')}
                </AppText>
              </View>
              <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

              <View style={styles.flatRow}>
                <AppText color="mutedForeground" style={styles.rowLabelText}>
                  {t('finance.loanApplicationReview.interestRate')}
                </AppText>
                <AppText style={[styles.rowValueText, { color: theme.foreground }]}>
                  {review.loan.annualInterestRate}% / năm
                </AppText>
              </View>
            </View>
          </View>

          {/* Phân vùng: Nét đứt giữa Section 2 và 3 */}
          <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

          {/* SECTION 3: Tài liệu chứng minh mục đích vay (Flat) */}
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
                    {t('finance.loanApplicationReview.supportingDocumentsTitle')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.sectionHeaderSubtitle} variant="caption">
                    {t('finance.loanApplicationReview.supportingDocumentsSubtitle')}
                  </AppText>
                </View>
              </View>
              <View
                style={[
                  styles.tagBadge,
                  { backgroundColor: isDark ? 'rgba(236, 72, 153, 0.2)' : '#FCE7F3' },
                ]}
              >
                <AppText style={{ color: isDark ? '#F472B6' : '#DB2777', fontSize: 13, fontWeight: '700' }}>
                  {supportingDocumentsResource.data?.length ?? 0} tệp
                </AppText>
              </View>
            </View>

            {/* Đường nét đậm phân cách dưới tiêu đề */}
            <View style={[styles.solidHairline, { backgroundColor: solidDividerColor }]} />

            {/* Documents List */}
            <View style={{ gap: 6 }}>
              {supportingDocumentsResource.data?.length ? (
                supportingDocumentsResource.data.map((document) => (
                  <View
                    key={document.id}
                    style={[
                      styles.docCardRow,
                      {
                        backgroundColor: theme.input,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <FileText color={theme.primary} size={15} />
                    <AppText
                      color="foreground"
                      numberOfLines={1}
                      style={{ flex: 1, fontSize: 13, fontWeight: '500' }}
                    >
                      {document.originalFileName}
                    </AppText>
                    {document.viewUrl ? (
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() =>
                          document.viewUrl
                            ? void WebBrowser.openBrowserAsync(document.viewUrl, { toolbarColor: theme.primary })
                            : undefined
                        }
                        style={[
                          styles.docViewButton,
                          {
                            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.surface,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '700' }}>
                          {t('finance.loanApplicationReview.viewDocument')}
                        </AppText>
                        <ExternalLink color={theme.primary} size={11} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ))
              ) : (
                <View
                  style={[
                    styles.emptyDocBox,
                    { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : modernBankingColors.surfaceSecondary, borderColor: theme.border },
                  ]}
                >
                  <AppText color="mutedForeground" style={{ fontSize: 13 }} variant="caption">
                    {t('finance.loanApplicationReview.noSupportingDocuments')}
                  </AppText>
                </View>
              )}
            </View>
          </View>

          {/* Phân vùng: Nét đứt giữa Section 3 và 4 */}
          <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

          {/* SECTION 4: Hợp đồng vay & Ký xác nhận (Flat) */}
          <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionTitleRow}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                <View
                  style={[
                    styles.sectionIconBox,
                    { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground },
                  ]}
                >
                  <ShieldCheck color={isDark ? '#34D399' : modernBankingColors.success} size={14} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.sectionHeaderTitle} variant="bodyStrong">
                    {t('finance.loanApplicationReview.loanContract')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.sectionHeaderSubtitle} variant="caption">
                    {fillTemplate(t('finance.loanApplicationReview.contractVersion'), contract.version)}
                  </AppText>
                </View>
              </View>

              {/* Status Badge */}
              <View
                style={[
                  styles.tagBadge,
                  {
                    backgroundColor: isSigned
                      ? isDark
                        ? 'rgba(16, 185, 129, 0.22)'
                        : '#DCFCE7'
                      : isDark
                        ? 'rgba(245, 158, 11, 0.2)'
                        : modernBankingColors.warningBackground,
                  },
                ]}
              >
                <AppText
                  style={{
                    color: isSigned ? modernBankingColors.success : modernBankingColors.warning,
                    fontSize: 13,
                    fontWeight: '700',
                  }}
                >
                  {isSigned
                    ? t('finance.loanApplicationReview.contractSigned')
                    : t('finance.loanApplicationReview.contractPending')}
                </AppText>
              </View>
            </View>

            {/* Đường nét đậm phân cách dưới tiêu đề */}
            <View style={[styles.solidHairline, { backgroundColor: solidDividerColor }]} />

            {/* Contract Details */}
            <View style={{ gap: 10 }}>
              {/* Nút xem hợp đồng điện tử */}
              <TouchableOpacity
                accessibilityLabel={t('finance.loanApplicationReview.viewContract')}
                accessibilityRole="button"
                onPress={viewContract}
                style={[
                  styles.viewContractButton,
                  {
                    backgroundColor: isDark ? 'rgba(240, 167, 56, 0.12)' : modernBankingColors.warningBackground,
                    borderColor: isDark ? 'rgba(240, 167, 56, 0.3)' : modernBankingColors.border,
                  },
                ]}
              >
                <FileText color={theme.primary} size={15} strokeWidth={2.2} />
                <AppText style={{ color: theme.primary, flex: 1, fontSize: 14, fontWeight: '700' }}>
                  {t('finance.loanApplicationReview.viewContract')}
                </AppText>
                <ExternalLink color={theme.primary} size={14} />
              </TouchableOpacity>

              {isSigned ? (
                <View
                  style={[
                    styles.signedInfoBox,
                    {
                      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.1)' : modernBankingColors.successBackground,
                      borderColor: isDark ? 'rgba(16, 185, 129, 0.25)' : modernBankingColors.border,
                    },
                  ]}
                >
                  <CheckCircle2 color={modernBankingColors.success} size={16} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText style={{ color: modernBankingColors.success, fontSize: 13, fontWeight: '700' }}>
                      {fillTemplate(t('finance.loanApplicationReview.signedAt'), formatDateTime(contract.signedAt))}
                    </AppText>
                    {contract.signatureMethod ? (
                      <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                        {t('finance.loanApplicationReview.signedMethod')}:{' '}
                        {contract.signatureMethod === 'HANDWRITTEN'
                          ? t('finance.loanApplicationReview.handwritten')
                          : t('finance.loanApplicationReview.smartCa')}
                      </AppText>
                    ) : null}
                  </View>
                </View>
              ) : (
                /* Signature Method selection if not yet signed */
                <View style={{ gap: 8, marginTop: 4 }}>
                  <AppText style={styles.sectionHeaderTitle} variant="bodyStrong">
                    {t('finance.loanApplicationReview.signatureMethod')}
                  </AppText>

                  {/* Radio 1: Ký viết tay */}
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected: signatureMethod === 'HANDWRITTEN' }}
                    onPress={() => setSignatureMethod('HANDWRITTEN')}
                    style={[
                      styles.methodCard,
                      {
                        backgroundColor:
                          signatureMethod === 'HANDWRITTEN'
                            ? isDark
                              ? 'rgba(240, 167, 56, 0.12)'
                              : modernBankingColors.warningBackground
                            : theme.input,
                        borderColor: signatureMethod === 'HANDWRITTEN' ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.radioOuter,
                        { borderColor: signatureMethod === 'HANDWRITTEN' ? theme.primary : theme.border },
                      ]}
                    >
                      {signatureMethod === 'HANDWRITTEN' ? (
                        <View style={[styles.radioInner, { backgroundColor: theme.primary }]} />
                      ) : null}
                    </View>
                    <View style={styles.methodIconBox}>
                      <PenTool color={signatureMethod === 'HANDWRITTEN' ? theme.primary : theme.mutedForeground} size={15} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText
                        style={{
                          color: signatureMethod === 'HANDWRITTEN' ? theme.foreground : theme.mutedForeground,
                          fontSize: 14,
                          fontWeight: signatureMethod === 'HANDWRITTEN' ? '700' : '600',
                        }}
                      >
                        {t('finance.loanApplicationReview.handwritten')}
                      </AppText>
                      <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }}>
                        {t('finance.loanApplicationReview.handwrittenDescription')}
                      </AppText>
                    </View>
                  </Pressable>

                  {/* Radio 2: Ký số SmartCA */}
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected: signatureMethod === 'SMART_CA' }}
                    onPress={() => setSignatureMethod('SMART_CA')}
                    style={[
                      styles.methodCard,
                      {
                        backgroundColor:
                          signatureMethod === 'SMART_CA'
                            ? isDark
                              ? 'rgba(240, 167, 56, 0.12)'
                              : modernBankingColors.warningBackground
                            : theme.input,
                        borderColor: signatureMethod === 'SMART_CA' ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.radioOuter,
                        { borderColor: signatureMethod === 'SMART_CA' ? theme.primary : theme.border },
                      ]}
                    >
                      {signatureMethod === 'SMART_CA' ? (
                        <View style={[styles.radioInner, { backgroundColor: theme.primary }]} />
                      ) : null}
                    </View>
                    <View style={styles.methodIconBox}>
                      <ShieldCheck color={signatureMethod === 'SMART_CA' ? theme.primary : theme.mutedForeground} size={15} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText
                        style={{
                          color: signatureMethod === 'SMART_CA' ? theme.foreground : theme.mutedForeground,
                          fontSize: 14,
                          fontWeight: signatureMethod === 'SMART_CA' ? '700' : '600',
                        }}
                      >
                        {t('finance.loanApplicationReview.smartCa')}
                      </AppText>
                      <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }}>
                        {t('finance.loanApplicationReview.smartCaDescription')}
                      </AppText>
                    </View>
                  </Pressable>

                  {/* Consent Checkbox */}
                  <View style={{ marginTop: 6 }}>
                    <ConsentCheckbox
                      checked={consentAccepted}
                      label={t('finance.loanApplicationReview.consent')}
                      onPress={() => setConsentAccepted((value) => !value)}
                    />
                  </View>
                </View>
              )}
            </View>
          </View>

          {/* Phân vùng: Nét đứt trước nút hành động */}
          <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

          {/* Thông báo lỗi nếu có */}
          {actionError ? (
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
                {actionError}
              </AppText>
            </View>
          ) : null}

          {/* Nút thao tác nằm ở cuối luồng ScrollView */}
          <View style={styles.actionButtonsContainer}>
            {!isSigned ? (
              <TouchableOpacity
                accessibilityLabel={t('finance.loanApplicationReview.signApplication')}
                accessibilityRole="button"
                disabled={!consentAccepted || actionInProgress}
                onPress={beginSelectedSignature}
                style={[
                  styles.flatSubmitButton,
                  {
                    backgroundColor: theme.primary,
                    opacity: !consentAccepted || actionInProgress ? 0.55 : 1,
                  },
                ]}
              >
                {actionInProgress ? (
                  <ActivityIndicator color={theme.primaryForeground} size="small" />
                ) : (
                  <>
                    <PenTool color={theme.primaryForeground} size={15} strokeWidth={2.2} />
                    <AppText style={{ color: theme.primaryForeground, fontSize: 14, fontWeight: '700' }}>
                      {t('finance.loanApplicationReview.signApplication')}
                    </AppText>
                    <ArrowRight color={theme.primaryForeground} size={15} strokeWidth={2.2} />
                  </>
                )}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                accessibilityLabel={t('finance.loanApplicationReview.done')}
                accessibilityRole="button"
                onPress={() => router.replace('/(app)/(tabs)/loans')}
                style={[
                  styles.flatSubmitButton,
                  {
                    backgroundColor: theme.primary,
                  },
                ]}
              >
                <Check color={theme.primaryForeground} size={16} strokeWidth={2.4} />
                <AppText style={{ color: theme.primaryForeground, fontSize: 14, fontWeight: '700' }}>
                  {t('finance.loanApplicationReview.done')}
                </AppText>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Modal Xác nhận ký hồ sơ vay */}
      <Modal
        animationType="fade"
        onRequestClose={() => setSignModalVisible(false)}
        transparent
        visible={signModalVisible}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            {/* Modal Header */}
            <View style={styles.modalHeaderRow}>
              <View
                style={[
                  styles.modalIconBox,
                  { backgroundColor: isDark ? 'rgba(240, 167, 56, 0.2)' : modernBankingColors.warningBackground },
                ]}
              >
                <ShieldCheck color={theme.primary} size={18} strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={styles.modalTitle} variant="bodyStrong">
                  {t('finance.loanApplicationReview.confirmSignTitle')}
                </AppText>
                <AppText color="mutedForeground" style={styles.modalSubtitle} variant="caption">
                  Kiểm tra cam kết và ký để hoàn tất hồ sơ
                </AppText>
              </View>
              <TouchableOpacity
                accessibilityLabel={t('finance.loanApplicationReview.cancel')}
                accessibilityRole="button"
                hitSlop={10}
                onPress={() => setSignModalVisible(false)}
                style={[styles.modalCloseBtn, { backgroundColor: theme.input }]}
              >
                <X color={theme.mutedForeground} size={15} />
              </TouchableOpacity>
            </View>

            {/* Đường nét đậm phân cách dưới tiêu đề */}
            <View style={[styles.solidHairline, { backgroundColor: solidDividerColor, marginBottom: 4, marginTop: 0 }]} />

            <ScrollView
              contentContainerStyle={{ gap: 10, paddingVertical: 6 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: 420 }}
            >
              {/* Snapshot Tóm tắt khoản vay & hợp đồng */}
              <View
                style={[
                  styles.modalSummaryBox,
                  { backgroundColor: theme.input, borderColor: theme.border },
                ]}
              >
                <View style={styles.modalSummaryRow}>
                  <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                    {t('finance.loanApplicationReview.amount')}
                  </AppText>
                  <AppText style={{ color: theme.primary, fontSize: 14, fontWeight: '800' }}>
                    {formatVnd(review.loan.amount, locale)}
                  </AppText>
                </View>
                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

                <View style={styles.modalSummaryRow}>
                  <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                    {t('finance.loanApplicationReview.term')} & {t('finance.loanApplicationReview.interestRate')}
                  </AppText>
                  <AppText style={{ color: theme.foreground, fontSize: 13, fontWeight: '600' }}>
                    {review.loan.termMonths} tháng • {review.loan.annualInterestRate}% / năm
                  </AppText>
                </View>
                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

                <View style={styles.modalSummaryRow}>
                  <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                    {t('finance.loanApplicationReview.fullName')}
                  </AppText>
                  <AppText style={{ color: theme.foreground, fontSize: 13, fontWeight: '600' }}>
                    {review.borrower.fullName || '—'}
                  </AppText>
                </View>
                <View style={[styles.rowDivider, { borderBottomColor: rowDividerColor }]} />

                <View style={styles.modalSummaryRow}>
                  <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                    {fillTemplate(t('finance.loanApplicationReview.contractVersion'), contract.version)}
                  </AppText>
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
                    <CheckCircle2 color={modernBankingColors.success} size={12} />
                    <AppText style={{ color: modernBankingColors.success, fontSize: 13, fontWeight: '700' }}>
                      Đã xác nhận điều khoản
                    </AppText>
                  </View>
                </View>
              </View>

              {/* Lựa chọn phương thức ký nhanh trong modal */}
              <View style={{ gap: 6 }}>
                <AppText style={{ fontSize: 13, fontWeight: '700' }}>
                  {t('finance.loanApplicationReview.signatureMethod')}
                </AppText>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => handleSelectMethod('HANDWRITTEN')}
                    style={[
                      styles.methodTab,
                      {
                        backgroundColor:
                          signatureMethod === 'HANDWRITTEN'
                            ? isDark
                              ? 'rgba(240, 167, 56, 0.18)'
                              : modernBankingColors.warningBackground
                            : theme.input,
                        borderColor: signatureMethod === 'HANDWRITTEN' ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <PenTool
                      color={signatureMethod === 'HANDWRITTEN' ? theme.primary : theme.mutedForeground}
                      size={13}
                    />
                    <AppText
                      style={{
                        color: signatureMethod === 'HANDWRITTEN' ? theme.primary : theme.mutedForeground,
                        fontSize: 13,
                        fontWeight: signatureMethod === 'HANDWRITTEN' ? '700' : '500',
                      }}
                    >
                      {t('finance.loanApplicationReview.handwritten')}
                    </AppText>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => handleSelectMethod('SMART_CA')}
                    style={[
                      styles.methodTab,
                      {
                        backgroundColor:
                          signatureMethod === 'SMART_CA'
                            ? isDark
                              ? 'rgba(240, 167, 56, 0.18)'
                              : modernBankingColors.warningBackground
                            : theme.input,
                        borderColor: signatureMethod === 'SMART_CA' ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <ShieldCheck
                      color={signatureMethod === 'SMART_CA' ? theme.primary : theme.mutedForeground}
                      size={13}
                    />
                    <AppText
                      style={{
                        color: signatureMethod === 'SMART_CA' ? theme.primary : theme.mutedForeground,
                        fontSize: 13,
                        fontWeight: signatureMethod === 'SMART_CA' ? '700' : '500',
                      }}
                    >
                      {t('finance.loanApplicationReview.smartCa')}
                    </AppText>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Vùng thực hiện ký */}
              {signatureMethod === 'HANDWRITTEN' ? (
                <View style={{ gap: 6 }}>
                  <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                    <AppText style={{ fontSize: 13, fontWeight: '700' }}>
                      {t('finance.loanApplicationReview.handwrittenTitle')}
                    </AppText>
                    <TouchableOpacity
                      hitSlop={8}
                      onPress={() => signaturePadRef.current?.clear()}
                      style={[
                        styles.clearBtn,
                        {
                          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <RotateCcw color={theme.mutedForeground} size={11} />
                      <AppText color="mutedForeground" style={{ fontSize: 13, fontWeight: '600' }}>
                        {t('finance.loanApplicationReview.clearSignature')}
                      </AppText>
                    </TouchableOpacity>
                  </View>

                  <LoanSignaturePad
                    backgroundColor={isDark ? 'rgba(0, 0, 0, 0.28)' : modernBankingColors.surfaceSecondary}
                    borderColor={theme.border}
                    height={150}
                    placeholder="Vẽ chữ ký của bạn vào khung này"
                    placeholderColor={isDark ? 'rgba(255, 255, 255, 0.3)' : modernBankingColors.textMuted}
                    ref={signaturePadRef}
                    strokeColor={theme.foreground}
                  />

                  <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                    {t('finance.loanApplicationReview.handwrittenDescription')}
                  </AppText>
                </View>
              ) : (
                <View
                  style={[
                    styles.smartCaCard,
                    {
                      backgroundColor: isDark ? 'rgba(240, 167, 56, 0.08)' : modernBankingColors.warningBackground,
                      borderColor: isDark ? 'rgba(240, 167, 56, 0.25)' : modernBankingColors.border,
                    },
                  ]}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                    <ShieldCheck color={theme.primary} size={16} />
                    <AppText style={{ color: theme.primary, fontSize: 14, fontWeight: '700' }}>
                      {smartCaTransaction?.status === 'SIGNED'
                        ? t('finance.loanApplicationReview.smartCaSigned')
                        : smartCaTransaction?.status === 'CANCELLED'
                          ? t('finance.loanApplicationReview.smartCaCancelled')
                          : smartCaTransaction?.status === 'EXPIRED'
                            ? t('finance.loanApplicationReview.smartCaExpired')
                            : smartCaTransaction?.status === 'FAILED'
                              ? t('finance.loanApplicationReview.smartCaFailed')
                              : t('finance.loanApplicationReview.smartCaPending')}
                    </AppText>
                  </View>
                  <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                    {smartCaTransaction
                      ? `${t('finance.loanApplicationReview.smartCaTransaction')}: ${smartCaTransactionReference(smartCaTransaction)?.slice(0, 18) ?? t('finance.loanApplicationReview.smartCaReferenceUnavailable')}…`
                      : smartCaConnection?.connected
                        ? t('finance.loanApplicationReview.smartCaPreparing')
                        : t('finance.loanApplicationReview.smartCaLinkRequired')}
                  </AppText>
                  {smartCaTransaction?.expiresAt ? (
                    <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                      {t('finance.loanApplicationReview.smartCaExpiresAt')}: {formatDateTime(smartCaTransaction.expiresAt)}
                    </AppText>
                  ) : null}
                  {smartCaTransaction?.guidance ? (
                    <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                      {smartCaTransaction.guidance}
                    </AppText>
                  ) : null}
                  {!smartCaTransaction && smartCaConnection?.connected && smartCaCredentials.length > 1 ? (
                    <View style={{ gap: 6 }}>
                      <AppText style={{ fontSize: 13, fontWeight: '700' }}>
                        {t('finance.loanApplicationReview.smartCaSelectCredential')}
                      </AppText>
                      {smartCaCredentials.map((credential) => (
                        <TouchableOpacity
                          key={credential.credentialId}
                          onPress={() => {
                            setSelectedCredentialId(credential.credentialId);
                            void initializeSmartCa(credential.credentialId);
                          }}
                          style={[styles.clearBtn, { borderColor: theme.border }]}
                        >
                          <AppText numberOfLines={2} style={{ fontSize: 13 }}>
                            {credential.certificate.subject ?? credential.credentialId.slice(0, 16)}
                          </AppText>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}
                </View>
              )}

              {/* Lời cam kết pháp lý */}
              <View
                style={[
                  styles.legalNoteBox,
                  {
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : modernBankingColors.surfaceSecondary,
                    borderColor: theme.border,
                  },
                ]}
              >
                <AppText color="mutedForeground" style={{ fontSize: 13, lineHeight: 19 }}>
                  {t('finance.loanApplicationReview.confirmSignMessage')}
                </AppText>
              </View>

              {/* Action Error nếu có */}
              {actionError ? (
                <View
                  style={[
                    styles.flatAlert,
                    {
                      backgroundColor: `${theme.destructive}12`,
                      borderColor: `${theme.destructive}35`,
                    },
                  ]}
                >
                  <CircleAlert color={theme.destructive} size={14} />
                  <AppText style={{ color: theme.destructive, flex: 1, fontSize: 13 }} variant="body">
                    {actionError}
                  </AppText>
                </View>
              ) : null}
            </ScrollView>

            {/* Đường nét đậm phân cách trên các nút thao tác */}
            <View style={[styles.solidHairline, { backgroundColor: solidDividerColor, marginBottom: 0, marginTop: 4 }]} />

            {/* Footer Buttons */}
            <View style={{ flexDirection: 'row', gap: 8, paddingTop: 10 }}>
              <TouchableOpacity
                disabled={actionInProgress}
                onPress={() => setSignModalVisible(false)}
                style={[
                  styles.modalActionButton,
                  {
                    backgroundColor: theme.input,
                    borderColor: theme.border,
                    borderWidth: 1,
                    flex: 1,
                  },
                ]}
              >
                <AppText style={{ color: theme.foreground, fontSize: 14, fontWeight: '600' }}>
                  {t('finance.loanApplicationReview.cancel')}
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                disabled={actionInProgress}
                onPress={() => {
                  if (signatureMethod === 'HANDWRITTEN') {
                    void confirmHandwrittenSignature();
                  } else if (!smartCaConnection?.connected) {
                    void linkSmartCa();
                  } else if (smartCaTransaction?.provider === 'VNPT_SMART_CA_MOCK') {
                    void confirmSmartCaSignature();
                  } else if (
                    smartCaTransaction &&
                    ['CANCELLED', 'EXPIRED', 'FAILED'].includes(smartCaTransaction.status)
                  ) {
                    retrySmartCa();
                  } else if (smartCaTransaction) {
                    void refreshSmartCaTransaction();
                  } else {
                    void initializeSmartCa(selectedCredentialId);
                  }
                }}
                style={[
                  styles.modalActionButton,
                  {
                    backgroundColor: theme.primary,
                    flex: 1.5,
                    opacity: actionInProgress ? 0.65 : 1,
                  },
                ]}
              >
                {actionInProgress ? (
                  <ActivityIndicator color={theme.primaryForeground} size="small" />
                ) : (
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                    <Check color={theme.primaryForeground} size={15} strokeWidth={2.4} />
                    <AppText style={{ color: theme.primaryForeground, fontSize: 14, fontWeight: '700' }}>
                      {signatureMethod === 'HANDWRITTEN'
                        ? t('finance.loanApplicationReview.confirm')
                        : !smartCaConnection?.connected
                          ? t('finance.loanApplicationReview.smartCaLink')
                          : smartCaTransaction && ['CANCELLED', 'EXPIRED', 'FAILED'].includes(smartCaTransaction.status)
                            ? t('finance.loanApplicationReview.smartCaRetry')
                            : smartCaTransaction
                              ? t('finance.loanApplicationReview.smartCaCheck')
                              : t('finance.loanApplicationReview.smartCaPrepare')}
                    </AppText>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  mainBlock: {
    gap: 2,
    width: '100%',
  },

  // Hero KPI Status Banner (Flat)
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
    marginTop: 1,
  },
  heroDivider: {
    height: 1,
    marginVertical: 10,
  },
  kpiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  kpiCol: {
    flex: 1,
  },
  kpiColLabel: {
    color: modernBankingColors.textMuted,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  kpiColVal: {
    fontSize: 13,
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
    paddingVertical: 6,
  },
  flatRowStacked: {
    gap: 3,
    paddingVertical: 6,
  },
  rowLabelText: {
    fontSize: 13,
  },
  rowValueText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'right',
  },
  rowValueMultiLine: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 19,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
  },

  // Documents
  docCardRow: {
    alignItems: 'center',
    borderRadius: 7,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 38,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  docViewButton: {
    alignItems: 'center',
    borderRadius: 5,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    minHeight: 28,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  emptyDocBox: {
    borderRadius: 7,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },

  // Contract View & Signatures
  viewContractButton: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  signedInfoBox: {
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 9,
    padding: 10,
  },
  methodCard: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  methodIconBox: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 22,
  },
  radioOuter: {
    alignItems: 'center',
    borderRadius: 9,
    borderWidth: 1.5,
    height: 18,
    justifyContent: 'center',
    width: 18,
  },
  radioInner: {
    borderRadius: 4.5,
    height: 9,
    width: 9,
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

  // Modals
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    borderRadius: 14,
    borderWidth: 1,
    gap: 0,
    maxWidth: 440,
    padding: 14,
    width: '100%',
  },
  modalHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    paddingBottom: 10,
  },
  modalIconBox: {
    alignItems: 'center',
    borderRadius: 8,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  modalTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  modalSubtitle: {
    fontSize: 13,
    marginTop: 1,
  },
  modalCloseBtn: {
    alignItems: 'center',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  modalSummaryBox: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  modalSummaryRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 28,
    paddingVertical: 4,
  },
  methodTab: {
    alignItems: 'center',
    borderRadius: 7,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    height: 36,
    justifyContent: 'center',
  },
  clearBtn: {
    alignItems: 'center',
    borderRadius: 5,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  smartCaCard: {
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
    padding: 10,
  },
  legalNoteBox: {
    borderRadius: 7,
    borderWidth: 1,
    padding: 8,
  },
  modalActionButton: {
    alignItems: 'center',
    borderRadius: 8,
    justifyContent: 'center',
    minHeight: 42,
  },
});
