import { estimateBorrowerSchedule } from './investment-schedule';
import { trustedBrowserUrl } from '@/services/api/trusted-browser-url';
import { startForegroundPolling } from '@/services/foreground-polling';
import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
ActivityIndicator,
Alert,
AppState,
Keyboard,
Modal,
Platform,
Pressable,
ScrollView,
StyleSheet,
TextInput,
TouchableOpacity,
View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import {
Check,
CircleAlert,
LockKeyhole,
PenTool,
RotateCcw,
ShieldCheck,
X,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { GradientHeader } from '@/components/navigation/app-header';
import {
apiErrorMessage,
financeApi,
useFinanceResource,
type ApiSmartCaConnection,
type ApiSmartCaCredential,
type ApiSmartCaSigningTransaction,
} from '@/features/finance/api/finance.api';
import { LoanSignaturePad, type LoanSignaturePadHandle } from '@/features/finance/components/loan-signature-pad';
import { formatSigningDateTime, formatVnd } from '@/features/finance/utils/formatters';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import { TransactionSmartOtpModal } from '@/features/auth/components/transaction-auth-modal';
import { smartOtpStorage } from '@/features/auth/services/smart-otp-storage';
import { useI18n } from '@/i18n/i18n-provider';

const SMART_CA_TERMINAL_STATUSES = new Set(['SIGNED', 'CANCELLED', 'EXPIRED', 'FAILED']);

function smartCaTransactionIdentifier(transaction: ApiSmartCaSigningTransaction): string | undefined {
  const legacyId = (transaction as ApiSmartCaSigningTransaction & { id?: unknown }).id;
  return [
    transaction.transactionId,
    legacyId,
    transaction.refTranId,
    transaction.providerTransactionId,
  ].find((value): value is string => typeof value === 'string' && value.length > 0);
}

function smartCaTransactionReference(transaction: ApiSmartCaSigningTransaction): string | undefined {
  return [transaction.refTranId, transaction.providerTransactionId, smartCaTransactionIdentifier(transaction)].find(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );
}

export function InvestConfirmationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    loanId,
    quantity: quantityParam,
    amount: amountParam,
    idempotencyKey,
    sourceSavingsAccountId,
  } = useLocalSearchParams<{
    loanId?: string;
    quantity?: string;
    amount?: string;
    idempotencyKey?: string;
    sourceSavingsAccountId?: string;
  }>();

  const theme = useTheme();
  const { isDark } = useAppTheme();
  const { locale, t } = useI18n();
  const constraintsResource = useFinanceResource(
    useCallback(() => financeApi.investmentConstraints(), []),
  );
  const unitAmount = constraintsResource.data?.inMultiplesOf ?? 0;

  const investmentAmount = amountParam
    ? Math.max(0, Number(amountParam))
    : quantityParam && unitAmount > 0
      ? Math.max(0, Number(quantityParam)) * unitAmount
      : 0;
  const quantity = unitAmount > 0 ? Math.max(0, Math.round(investmentAmount / unitAmount)) : 0;

  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const currentLoan = useMemo(() => {
    return resource.data?.find((item) => item.id === loanId) ?? null;
  }, [resource.data, loanId]);

  const purpose = currentLoan?.purpose || t('ui.common.unknown');
  const totalLoanPrincipal = currentLoan ? Number(currentLoan.amount) : 0;
  const annualRate = currentLoan ? Number(currentLoan.annualInterestRate) : 0;
  const termMonths = currentLoan?.termMonths ?? 0;

  const shareRatio = totalLoanPrincipal > 0 ? investmentAmount / totalLoanPrincipal : 1;

  const totalExpectedIncome = useMemo(() => {
    const { totalBorrowerInterest } = estimateBorrowerSchedule(
      totalLoanPrincipal, annualRate, termMonths, currentLoan?.productAmortizationType,
    );
    const totalInvestorProfit = Math.round(totalBorrowerInterest * shareRatio);
    return investmentAmount + totalInvestorProfit;
  }, [investmentAmount, totalLoanPrincipal, annualRate, termMonths, shareRatio, currentLoan?.productAmortizationType]);

  const deferredSigning = currentLoan?.contractFlowVersion === 2;
  const [agreed, setAgreed] = useState(false);

  const [pin, setPin] = useState<string>('');
  const [verifiedPin, setVerifiedPin] = useState<string | null>(null);
  const [pinModalVisible, setPinModalVisible] = useState<boolean>(false);
  const [otpModalVisible, setOtpModalVisible] = useState<boolean>(false);
  const pinInputRef = useRef<TextInput>(null);
  const otpOpenTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? null);
  const [signatureModalVisible, setSignatureModalVisible] = useState<boolean>(false);
  const [signatureMethod, setSignatureMethod] = useState<'HANDWRITTEN' | 'SMART_CA'>('HANDWRITTEN');
  const [signatureData, setSignatureData] = useState<string | null>(null);
  const [smartCaConnection, setSmartCaConnection] = useState<ApiSmartCaConnection | undefined>(undefined);
  const [smartCaCredentials, setSmartCaCredentials] = useState<ApiSmartCaCredential[]>([]);
  const [selectedCredentialId, setSelectedCredentialId] = useState<string | undefined>(undefined);
  const [smartCaTransaction, setSmartCaTransaction] = useState<ApiSmartCaSigningTransaction | undefined>(undefined);
  const [smartCaActionInProgress, setSmartCaActionInProgress] = useState<boolean>(false);
  const smartCaPollLockRef = useRef(false);
  const smartCaActionLockRef = useRef(false);

  const [pinVerifying, setPinVerifying] = useState<boolean>(false);
  const signaturePadRef = useRef<LoanSignaturePadHandle>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);

  const loadSmartCaConnection = useCallback(async () => {
    const connection = await financeApi.smartCaConnection();
    setSmartCaConnection(connection);
    return connection;
  }, []);

  const initializeSmartCa = useCallback(async (credentialId?: string) => {
    if (!loanId || smartCaActionLockRef.current) return;
    smartCaActionLockRef.current = true;
    setSmartCaActionInProgress(true);
    setErrorMessage(null);
    try {
      const connection = await loadSmartCaConnection();
      if (!connection.connected || connection.status !== 'ACTIVE') return;
      const current = await financeApi.getCurrentInvestorSmartCaSigningTransaction(loanId);
      if (current) {
        setSmartCaTransaction(current);
        return;
      }
      const credentials = await financeApi.smartCaCredentials();
      setSmartCaCredentials(credentials);
      const resolvedCredentialId = credentialId ?? selectedCredentialId ?? connection.defaultCredentialId ?? undefined;
      if (!resolvedCredentialId && credentials.length !== 1) return;
      const selected = resolvedCredentialId ?? credentials[0]?.credentialId;
      setSelectedCredentialId(selected);
      const transaction = await financeApi.createInvestorSmartCaSigningTransaction(loanId, {
        credentialId: selected,
      });
      setSmartCaTransaction(transaction);
    } catch (reason) {
      setErrorMessage(apiErrorMessage(reason));
    } finally {
      smartCaActionLockRef.current = false;
      setSmartCaActionInProgress(false);
    }
  }, [loadSmartCaConnection, loanId, selectedCredentialId]);

  const handleExecuteSmartCaInvestment = async (tx?: ApiSmartCaSigningTransaction) => {
    if (submitting) return;
    const currentTx = tx ?? smartCaTransaction;
    if (!currentTx || currentTx.status !== 'SIGNED') return;
    if (!loanId) {
      setErrorMessage(t('ui.investor.loanNotFound'));
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const smartCaTxId = smartCaTransactionIdentifier(currentTx);
      const investment = await financeApi.createInvestment(
        loanId,
        investmentAmount,
        undefined,
        undefined,
        'SMART_CA',
        sourceSavingsAccountId,
        idempotencyKey,
        undefined,
        smartCaTxId,
      );

      setPin('');
      setPinModalVisible(false);
      setSignatureData(null);
      setSmartCaTransaction(undefined);
      router.replace({
        pathname: '/(app)/investments/contract',
        params: {
          loanId,
          quantity: String(quantity),
          amount: String(investmentAmount),
          investmentId: investment.id,
        },
      });
    } catch (reason) {
      setErrorMessage(apiErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  const refreshSmartCaTransaction = useCallback(async () => {
    if (!loanId || !smartCaTransaction || smartCaPollLockRef.current || smartCaActionLockRef.current) return;
    const transactionId = smartCaTransactionIdentifier(smartCaTransaction);
    if (!transactionId) {
      setErrorMessage(t('finance.loanApplicationReview.smartCaInvalidResponse'));
      return;
    }
    smartCaPollLockRef.current = true;
    try {
      const refreshed = await financeApi.getInvestorSmartCaSigningTransaction(loanId, transactionId);
      setSmartCaTransaction(refreshed);
      if (refreshed.status === 'SIGNED') {
        setSignatureModalVisible(false);
        void handleExecuteSmartCaInvestment(refreshed);
      }
    } catch (reason) {
      setErrorMessage(apiErrorMessage(reason));
      void loadSmartCaConnection().catch(() => undefined);
    } finally {
      smartCaPollLockRef.current = false;
    }
  }, [loadSmartCaConnection, loanId, smartCaTransaction, t]);

  const linkSmartCa = async () => {
    if (smartCaActionLockRef.current) return;
    smartCaActionLockRef.current = true;
    setSmartCaActionInProgress(true);
    setErrorMessage(null);
    try {
      const redirectTarget = Linking.createURL('smart-ca-callback');
      const authorization = await financeApi.startSmartCaAuthorization(redirectTarget);
      await WebBrowser.openAuthSessionAsync(
        trustedBrowserUrl(authorization.authorizationUrl, 'smart-ca'),
        redirectTarget,
      );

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
        setErrorMessage(t('finance.loanApplicationReview.smartCaLinkIncomplete'));
        return;
      }
      setErrorMessage(null);
      smartCaActionLockRef.current = false;
      setSmartCaActionInProgress(false);
      await initializeSmartCa();
    } catch (reason) {
      setErrorMessage(apiErrorMessage(reason));
    } finally {
      smartCaActionLockRef.current = false;
      setSmartCaActionInProgress(false);
    }
  };

  const retrySmartCa = () => {
    setSmartCaTransaction(undefined);
    setErrorMessage(null);
    void initializeSmartCa(selectedCredentialId);
  };

  const confirmSmartCaSignature = async () => {
    if (!loanId || !smartCaTransaction || smartCaActionLockRef.current) return;
    const transactionId = smartCaTransactionIdentifier(smartCaTransaction);
    if (!transactionId) {
      setErrorMessage(t('finance.loanApplicationReview.smartCaInvalidResponse'));
      return;
    }
    smartCaActionLockRef.current = true;
    setErrorMessage(null);
    setSmartCaActionInProgress(true);
    try {
      const confirmed = await financeApi.confirmInvestorSmartCaSigningTransaction(loanId, transactionId);
      setSmartCaTransaction(confirmed);
      if (confirmed.status === 'SIGNED') {
        setSignatureModalVisible(false);
        void handleExecuteSmartCaInvestment(confirmed);
      }
    } catch (reason) {
      setErrorMessage(apiErrorMessage(reason));
    } finally {
      smartCaActionLockRef.current = false;
      setSmartCaActionInProgress(false);
    }
  };

  const handleSelectMethod = (method: 'HANDWRITTEN' | 'SMART_CA') => {
    setSignatureMethod(method);
    setErrorMessage(null);
    if (method === 'HANDWRITTEN') {
      signaturePadRef.current?.clear();
    } else if (method === 'SMART_CA') {
      if (!smartCaTransaction) {
        void initializeSmartCa();
      }
    }
  };

  useEffect(() => {
    if (!signatureModalVisible || signatureMethod !== 'SMART_CA') return;

    if (smartCaTransaction && !SMART_CA_TERMINAL_STATUSES.has(smartCaTransaction.status)) {
      return startForegroundPolling(() => void refreshSmartCaTransaction(), 5_000);
    }

    if (!smartCaTransaction) {
      const subscription = AppState.addEventListener('change', async (state) => {
        if (state === 'active' && !smartCaActionLockRef.current) {
          try {
            const conn = await loadSmartCaConnection();
            if (conn.connected && conn.status === 'ACTIVE') {
              setErrorMessage(null);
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
    signatureModalVisible,
    signatureMethod,
    smartCaTransaction,
  ]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const height = e?.endCoordinates?.height ?? 0;
      if (height > 0) {
        setKeyboardHeight(height);
      }
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
      if (otpOpenTimeoutRef.current) clearTimeout(otpOpenTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (pinModalVisible) {
      const t0 = setTimeout(() => pinInputRef.current?.focus(), 80);
      const t1 = setTimeout(() => pinInputRef.current?.focus(), 200);
      const t2 = setTimeout(() => pinInputRef.current?.focus(), 350);
      const t3 = setTimeout(() => pinInputRef.current?.focus(), 500);
      return () => {
        clearTimeout(t0);
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
      };
    }
  }, [pinModalVisible]);

  const handleConfirmPress = () => {
    if (!agreed) {
      Alert.alert(t('ui.investor.termsNotAcceptedTitle'), t('ui.investor.termsNotAcceptedMessage'));
      return;
    }
    if (!loanId || !currentLoan || investmentAmount <= 0) {
      setErrorMessage(t('ui.investor.missingLoanInfo'));
      return;
    }
    setPin('');
    setVerifiedPin(null);
    setOtpModalVisible(false);
    setErrorMessage(null);
    if (deferredSigning) {
      setPinModalVisible(true);
      return;
    }
    setSmartCaTransaction(undefined);
    setSignatureModalVisible(true);
    if (signatureMethod === 'HANDWRITTEN') {
      signaturePadRef.current?.clear();
    } else if (signatureMethod === 'SMART_CA') {
      void initializeSmartCa();
    }
  };

  const handleSignatureConfirmed = async () => {
    if (signatureMethod === 'HANDWRITTEN') {
      if (!signaturePadRef.current?.hasSignature()) {
        setErrorMessage(t('ui.investor.signatureRequired'));
        return;
      }
      try {
        const captured = await signaturePadRef.current.capture();
        setSignatureData(captured);
        setErrorMessage(null);
        setSignatureModalVisible(false);
        setPinModalVisible(true);
        setTimeout(() => pinInputRef.current?.focus(), 120);
      } catch {
        setErrorMessage(t('ui.investor.signatureCaptureFailed'));
      }
    } else {
      if (!smartCaTransaction || smartCaTransaction.status !== 'SIGNED') {
        setErrorMessage(t('finance.loanApplicationReview.smartCaPending'));
        return;
      }
      setErrorMessage(null);
      setSignatureModalVisible(false);
      void handleExecuteSmartCaInvestment(smartCaTransaction);
    }
  };

  const handlePinChange = (val: string) => {
    if (pinVerifying || submitting) return;
    const cleaned = val.replace(/[^0-9]/g, '').slice(0, 6);
    setPin(cleaned);
    if (cleaned.length < 6) setErrorMessage(null);
    if (cleaned.length === 6) {
      Keyboard.dismiss();
      void handleVerifyPinForOtp(cleaned);
    }
  };

  const handleVerifyPinForOtp = async (pinValue: string) => {
    if (submitting || pinVerifying) return;
    if (!deferredSigning && signatureMethod === 'HANDWRITTEN' && !signatureData) return;
    if (!loanId) {
      setErrorMessage(t('ui.investor.loanNotFound'));
      return;
    }

    setPinVerifying(true);
    setErrorMessage(null);
    let smartOtpSetupMessage: string | null = null;
    try {
      await accountSecurityApi.verifyTransactionPin(pinValue);
      if (!currentUserId) {
        smartOtpSetupMessage = t('ui.investor.smartOtpCredentialMissing');
        throw new Error(smartOtpSetupMessage);
      }
      const securityStatus = await accountSecurityApi.getStatus();
      if (!securityStatus.smartOtpEnabled) {
        smartOtpSetupMessage = t('ui.investor.smartOtpNotActive');
        throw new Error(smartOtpSetupMessage);
      }
      const credential = await smartOtpStorage.getSmartOtpSecret(currentUserId);
      if (!credential) {
        smartOtpSetupMessage = t('ui.investor.smartOtpCredentialMissing');
        throw new Error(smartOtpSetupMessage);
      }
      setVerifiedPin(pinValue);
      setPin('');
      setPinModalVisible(false);
      setKeyboardHeight(0);
      if (otpOpenTimeoutRef.current) clearTimeout(otpOpenTimeoutRef.current);
      otpOpenTimeoutRef.current = setTimeout(() => setOtpModalVisible(true), 150);
    } catch (reason) {
      setPin('');
      setErrorMessage(smartOtpSetupMessage ?? apiErrorMessage(reason));
      if (smartOtpSetupMessage) {
        Alert.alert(
          t('ui.investor.smartOtpUnavailableTitle'),
          smartOtpSetupMessage,
          [
            { text: t('ui.common.cancel'), style: 'cancel' },
            {
              text: t('ui.investor.smartOtpReactivate'),
              onPress: () => {
                setPinModalVisible(false);
                router.push('/settings/smart-otp');
              },
            },
          ],
        );
      }
    } finally {
      setPinVerifying(false);
    }
  };

  const handleExecuteInvestment = async (pinValue: string, smartOtpValue: string) => {
    if (submitting || pinVerifying) return;
    if (!agreed || !currentLoan) return;
    if (!deferredSigning && signatureMethod === 'HANDWRITTEN' && !signatureData) return;
    if (!deferredSigning && signatureMethod === 'SMART_CA' && (!smartCaTransaction || smartCaTransaction.status !== 'SIGNED')) return;
    if (!loanId) {
      setErrorMessage(t('ui.investor.loanNotFound'));
      return;
    }
    if (!pinValue || !/^\d{6}$/.test(smartOtpValue)) {
      setErrorMessage(t('ui.investor.smartOtpGenerationFailed'));
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const smartCaTxId = !deferredSigning && signatureMethod === 'SMART_CA' ? smartCaTransactionIdentifier(smartCaTransaction!) : undefined;

      const investment = await financeApi.createInvestment(
        loanId,
        investmentAmount,
        smartOtpValue,
        pinValue,
        deferredSigning ? undefined : signatureMethod,
        sourceSavingsAccountId,
        idempotencyKey,
        !deferredSigning && signatureMethod === 'HANDWRITTEN' ? (signatureData ?? undefined) : undefined,
        smartCaTxId,
        deferredSigning ? agreed : undefined,
      );

      setPin('');
      setVerifiedPin(null);
      setPinModalVisible(false);
      setOtpModalVisible(false);
      setSignatureData(null);
      setSmartCaTransaction(undefined);
      router.replace({
        pathname: '/(app)/investments/contract',
        params: {
          loanId,
          quantity: String(quantity),
          amount: String(investmentAmount),
          investmentId: investment.id,
        },
      });
    } catch (reason) {
      setErrorMessage(apiErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseOtpModal = () => {
    if (submitting) return;
    Keyboard.dismiss();
    setOtpModalVisible(false);
    setVerifiedPin(null);
    setErrorMessage(null);
  };

  const handleClosePinModal = () => {
    if (pinVerifying) return;
    Keyboard.dismiss();
    setPinModalVisible(false);
    setPin('');
    setKeyboardHeight(0);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => router.back()}
        subtitle={t('ui.investor.confirmationStep')}
        title={t('ui.investor.confirmationTitle')}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={[styles.summaryCard, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: isDark ? '#374151' : modernBankingColors.border }]}>
          <AppText style={[styles.cardHeading, { color: theme.foreground }]}>
            {t('ui.investor.confirmationInfo')}
          </AppText>

          <View style={styles.infoRow}>
            <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
              {t('ui.investor.loan')}
            </AppText>
            <AppText
              numberOfLines={2}
              style={[styles.infoValue, { color: theme.foreground }]}
            >
              {purpose}
            </AppText>
          </View>

          <View style={styles.infoRow}>
            <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
              {t('ui.investor.scale')}
            </AppText>
            <AppText style={[styles.infoValue, { color: theme.foreground }]}>
              {t('ui.investor.quantityShares', { quantity, amount: formatVnd(unitAmount, locale) })}
            </AppText>
          </View>

          <View style={styles.infoRow}>
            <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
              {t('ui.investor.annualRateLabel')}
            </AppText>
            <AppText style={[styles.infoValue, { color: theme.primary }]}>
              {t('ui.investor.annualRate', { rate: annualRate.toFixed(1) })}
            </AppText>
          </View>

          <View style={styles.infoRow}>
            <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
              {t('ui.investor.expectedIncome')}
            </AppText>
            <AppText style={[styles.infoValue, { color: modernBankingColors.success, fontWeight: '700' }]}>
              {formatVnd(totalExpectedIncome, locale)}
            </AppText>
          </View>

          <View style={[styles.cardDivider, { backgroundColor: `${theme.border}50` }]} />

          <View style={styles.totalRow}>
            <AppText style={[styles.totalLabel, { color: theme.mutedForeground }]}>
              {t('ui.investor.totalPayment')}
            </AppText>
            <AppText style={[styles.totalValue, { color: theme.foreground }]}>
              {formatVnd(investmentAmount, locale)}
            </AppText>
          </View>
        </View>

        {deferredSigning ? (
          <AppText color="mutedForeground" style={{ marginTop: 16 }}>{t('signing.fundingNote')}</AppText>
        ) : null}
        <TouchableOpacity
          accessibilityRole="checkbox"
          accessibilityState={{ checked: agreed }}
          activeOpacity={0.8}
          onPress={() => setAgreed((prev) => !prev)}
          style={styles.agreementRow}
        >
          <View
            style={[
              styles.checkboxBox,
              {
                backgroundColor: agreed ? theme.primary : theme.input,
                borderColor: agreed ? theme.primary : theme.border,
              },
            ]}
          >
            {agreed ? <Check color={modernBankingColors.white} size={9} strokeWidth={3} /> : null}
          </View>

          <AppText style={[styles.agreementText, { color: theme.mutedForeground }]}>
            {t('ui.investor.termsAgreement')}{' '}
            <AppText style={[styles.agreementHighlight, { color: theme.foreground }]}>
              {t('ui.investor.investmentTerms')}
            </AppText>{' '}
            {t('ui.investor.and')}{' '}
            <AppText style={[styles.agreementHighlight, { color: theme.foreground }]}>
              {t('ui.investor.privacyPolicy')}
            </AppText>{' '}
            P2P Lending.
          </AppText>
        </TouchableOpacity>

        <View style={{ marginTop: 12 }}>
          <TouchableOpacity
            activeOpacity={0.8}
            disabled={!agreed || !currentLoan || submitting}
            onPress={handleConfirmPress}
            style={[
              styles.confirmButton,
              { backgroundColor: theme.primary, opacity: agreed ? 1 : 0.4 },
            ]}
          >
            <AppText style={styles.confirmButtonText}>{deferredSigning ? t('signing.confirmFunding') : t('ui.investor.investmentSigningButton')}</AppText>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <Modal
        animationType="slide"
        onRequestClose={handleClosePinModal}
        onShow={() => {
          pinInputRef.current?.focus();
          setTimeout(() => pinInputRef.current?.focus(), 120);
        }}
        statusBarTranslucent
        transparent
        visible={pinModalVisible}
      >
        <View
          style={[
            styles.modalBackdrop,
            keyboardHeight > 0 ? { paddingBottom: keyboardHeight } : null,
          ]}
        >
          <Pressable
            onPress={handleClosePinModal}
            style={StyleSheet.absoluteFill}
          />

          <View style={[styles.pinSheetCard, { backgroundColor: theme.surface, zIndex: 10, elevation: 10 }]}>
            <View style={styles.sheetHandleWrap}>
              <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            </View>

            <View style={styles.sheetTitleRow}>
              <View style={{ width: 24 }} />
              <AppText style={[styles.sheetTitle, { color: theme.foreground }]}>
                {t('ui.investor.pinTitle')}
              </AppText>
              <TouchableOpacity
                hitSlop={10}
                onPress={handleClosePinModal}
                style={styles.closeBtn}
              >
                <X color={theme.mutedForeground} size={20} />
              </TouchableOpacity>
            </View>

            <AppText style={[styles.sheetSubtitle, { color: theme.mutedForeground }]}>
              {t('ui.investor.pinSubtitle')}
            </AppText>

            <View style={styles.pinShieldWrap}>
              <View style={[styles.pinShieldIconBox, { backgroundColor: theme.input }]}>
                {pinVerifying ? (
                  <ActivityIndicator color={theme.primary} />
                ) : (
                  <LockKeyhole color={theme.foreground} size={22} />
                )}
              </View>
            </View>

            <View style={styles.pinBoxesContainer}>
              <View pointerEvents="none" style={styles.pinBoxesRow}>
                {[0, 1, 2, 3, 4, 5].map((index) => {
                  const char = pin[index];
                  const isFocused = pin.length === index;
                  return (
                    <View
                      key={index}
                      style={[
                        styles.pinBox,
                        {
                          backgroundColor: theme.input,
                          borderColor: isFocused ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      {char ? (
                        <View style={[styles.pinDot, { backgroundColor: theme.foreground }]} />
                      ) : null}
                    </View>
                  );
                })}
              </View>

              <TextInput
                autoFocus
                caretHidden
                inputMode="numeric"
                keyboardType={Platform.OS === 'ios' ? 'number-pad' : 'numeric'}
                maxLength={6}
                onChangeText={handlePinChange}
                ref={pinInputRef}
                showSoftInputOnFocus
                style={styles.realOverlayInput}
                value={pin}
              />
            </View>

            <TouchableOpacity
              onPress={() =>
                Alert.alert(
                  t('ui.investor.forgotPinTitle'),
                  t('ui.investor.forgotPinMessage'),
                )
              }
              style={{ marginTop: 20, alignItems: 'center' }}
            >
              <AppText style={[styles.forgotPinText, { color: theme.primary }]}>
                {t('ui.investor.forgotPin')}
              </AppText>
            </TouchableOpacity>

            {errorMessage ? (
              <AppText style={[styles.pinGuideText, { color: modernBankingColors.error }]}>
                {errorMessage}
              </AppText>
            ) : (
              <AppText style={[styles.pinGuideText, { color: theme.mutedForeground }]}>
                {t('ui.investor.pinGuide')}
              </AppText>
            )}
          </View>
        </View>
      </Modal>

      <TransactionSmartOtpModal
        errorMessage={errorMessage}
        onClose={handleCloseOtpModal}
        onSubmit={(smartOtp) =>
          void handleExecuteInvestment(verifiedPin ?? '', smartOtp)
        }
        submitButtonText={t('ui.common.confirm')}
        subtitle={purpose || t('ui.investor.confirmationTitle')}
        title={t('signing.otp')}
        userId={currentUserId}
        visible={otpModalVisible}
        working={submitting}
      />

      <Modal
        animationType="slide"
        onRequestClose={() => setSignatureModalVisible(false)}
        statusBarTranslucent
        transparent
        visible={signatureModalVisible}
      >
        <View style={[styles.signatureBackdrop, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <Pressable onPress={() => setSignatureModalVisible(false)} style={StyleSheet.absoluteFill} />
          <View style={[styles.signatureCard, { backgroundColor: theme.surface }]}>
            <View style={styles.signatureTitleRow}>
              <View style={[styles.signatureIcon, { backgroundColor: `${theme.primary}18` }]}>
                {signatureMethod === 'SMART_CA' ? (
                  <ShieldCheck color={theme.primary} size={18} />
                ) : (
                  <PenTool color={theme.primary} size={18} />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={[styles.signatureTitle, { color: theme.foreground }]}>
                  {t('ui.investor.signatureTitle')}
                </AppText>
                <AppText style={[styles.signatureSubtitle, { color: theme.mutedForeground }]}>
                  {t('finance.loanApplicationReview.signatureMethod')}
                </AppText>
              </View>
              <TouchableOpacity onPress={() => setSignatureModalVisible(false)} style={styles.closeBtn}>
                <X color={theme.mutedForeground} size={20} />
              </TouchableOpacity>
            </View>

            <View style={styles.methodSelectorWrap}>
              <View style={styles.methodTabsRow}>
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

            {signatureMethod === 'HANDWRITTEN' ? (
              <View style={{ gap: 8 }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700', color: theme.foreground }}>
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
                  backgroundColor={theme.input}
                  borderColor={theme.border}
                  height={140}
                  placeholder={t('ui.investor.signaturePlaceholder')}
                  placeholderColor={theme.mutedForeground}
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
                    {t('finance.loanApplicationReview.smartCaExpiresAt')}: {formatSigningDateTime(smartCaTransaction.expiresAt, locale)}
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

            {errorMessage ? (
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: `${theme.destructive}12`,
                  borderColor: `${theme.destructive}35`,
                  borderRadius: 10,
                  borderWidth: 1,
                  flexDirection: 'row',
                  gap: 6,
                  padding: 8,
                }}
              >
                <CircleAlert color={theme.destructive} size={14} />
                <AppText color="destructive" style={[styles.signatureError, { flex: 1, textAlign: 'left' }]}>
                  {errorMessage}
                </AppText>
              </View>
            ) : null}

            <View style={styles.signatureActions}>
              <TouchableOpacity
                disabled={smartCaActionInProgress || submitting}
                onPress={() => setSignatureModalVisible(false)}
                style={[styles.signatureCancelButton, { backgroundColor: theme.input }]}
              >
                <AppText style={[styles.signatureCancelText, { color: theme.foreground }]}>
                  {t('ui.common.cancel')}
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={smartCaActionInProgress || submitting}
                onPress={() => {
                  if (signatureMethod === 'HANDWRITTEN') {
                    void handleSignatureConfirmed();
                  } else if (!smartCaConnection?.connected) {
                    void linkSmartCa();
                  } else if (smartCaTransaction?.status === 'SIGNED') {
                    void handleSignatureConfirmed();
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
                  styles.signatureConfirmButton,
                  {
                    backgroundColor: theme.primary,
                    opacity: smartCaActionInProgress || submitting ? 0.65 : 1,
                  },
                ]}
              >
                {smartCaActionInProgress ? (
                  <ActivityIndicator color={modernBankingColors.white} size="small" />
                ) : (
                  <AppText style={styles.signatureConfirmText}>
                    {signatureMethod === 'HANDWRITTEN'
                      ? t('ui.investor.signatureContinue')
                      : !smartCaConnection?.connected
                        ? t('finance.loanApplicationReview.smartCaLink')
                        : smartCaTransaction?.status === 'SIGNED'
                          ? t('ui.investor.signatureContinue')
                          : smartCaTransaction?.provider === 'VNPT_SMART_CA_MOCK'
                            ? (locale === 'vi' ? 'Xác nhận ký (Mô phỏng)' : 'Confirm Sign (Mock)')
                            : smartCaTransaction && ['CANCELLED', 'EXPIRED', 'FAILED'].includes(smartCaTransaction.status)
                              ? t('finance.loanApplicationReview.smartCaRetry')
                              : smartCaTransaction
                                ? t('finance.loanApplicationReview.smartCaCheck')
                                : t('finance.loanApplicationReview.smartCaPrepare')}
                  </AppText>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingTop: 8,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  backButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    fontSize: 14,
    fontWeight: '600',
  },
  stepTrack: {
    height: 2.5,
    width: '100%',
  },
  stepFill: {
    height: '100%',
  },
  scrollContent: {
    alignSelf: 'center',
    gap: 8,
    maxWidth: 520,
    paddingBottom: 24,
    paddingHorizontal: cardLayout.gutter,
    paddingTop: 8,
    width: '100%',
  },

  summaryCard: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
    width: '100%',
  },
  cardHeading: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 8,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  infoLabel: {
    fontSize: 14,
    fontWeight: '400',
    flexShrink: 0,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
    textAlign: 'right',
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
    width: '100%',
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0,
  },
  totalValue: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },

  agreementRow: {
    marginTop: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkboxBox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agreementText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 19,
  },
  agreementHighlight: {
    fontSize: 14,
    fontWeight: '600',
  },

  confirmButton: {
    height: 48,
    minHeight: 48,
    width: '100%',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButtonText: {
    color: modernBankingColors.white,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  pinSheetCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    paddingHorizontal: 22,
    paddingBottom: 24,
    paddingTop: 12,
  },
  sheetHandleWrap: {
    alignItems: 'center',
    marginBottom: 8,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  sheetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sheetTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  closeBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetSubtitle: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 4,
  },
  pinShieldWrap: {
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 16,
  },
  pinShieldIconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBoxesContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: 56,
  },
  pinBoxesRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
  },
  pinBox: {
    width: 46,
    height: 54,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDot: {
    width: 13,
    height: 13,
    borderRadius: 6.5,
  },
  realOverlayInput: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    opacity: 0.01,
    color: 'transparent',
    backgroundColor: 'transparent',
  },
  forgotPinText: {
    fontSize: 14,
    fontWeight: '700',
  },
  pinGuideText: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 10,
  },

  signatureBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
  },
  signatureCard: {
    borderRadius: 16,
    padding: 12,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  signatureTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  signatureIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signatureTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  signatureSubtitle: {
    fontSize: 14,
    marginTop: 3,
  },
  signatureError: {
    fontSize: 14,
    textAlign: 'center',
  },
  signatureActions: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  signatureCancelButton: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signatureCancelText: {
    fontSize: 15,
    fontWeight: '600',
  },
  signatureConfirmButton: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signatureConfirmText: {
    color: modernBankingColors.white,
    fontSize: 15,
    fontWeight: '600',
  },
  methodSelectorWrap: {
    gap: 6,
  },
  methodTabsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  methodTab: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    paddingVertical: 9,
  },
  clearBtn: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  smartCaCard: {
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
    padding: 12,
  },
});
