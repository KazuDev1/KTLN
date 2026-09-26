import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  Alert,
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
import {
  Check,
  LockKeyhole,
  PenTool,
  ShieldCheck,
  X,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  apiErrorMessage,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { LoanSignaturePad, type LoanSignaturePadHandle } from '@/features/finance/components/loan-signature-pad';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import { smartOtpStorage } from '@/features/auth/services/smart-otp-storage';
import { generateSmartOtp } from '@/features/auth/services/smart-otp-generator';
import { useI18n } from '@/i18n/i18n-provider';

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
    const n = termMonths;
    const r = annualRate / 100 / 12;
    const L = totalLoanPrincipal;

    let pmt = 0;
    if (r > 0) {
      const compound = Math.pow(1 + r, n);
      pmt = (L * r * compound) / (compound - 1);
    } else {
      pmt = L / n;
    }

    let remainingBalance = L;
    let totalBorrowerInterest = 0;

    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      const interest = remainingBalance * r;
      totalBorrowerInterest += interest;

      let principal = isLast ? remainingBalance : pmt - interest;
      if (principal > remainingBalance) {
        principal = remainingBalance;
      }
      remainingBalance = Math.max(0, remainingBalance - principal);
    }

    const totalInvestorProfit = Math.round(totalBorrowerInterest * shareRatio);
    return investmentAmount + totalInvestorProfit;
  }, [investmentAmount, totalLoanPrincipal, annualRate, termMonths, shareRatio]);

  const [agreed, setAgreed] = useState<boolean>(true);

  const [pin, setPin] = useState<string>('');
  const [pinModalVisible, setPinModalVisible] = useState<boolean>(false);
  const pinInputRef = useRef<TextInput>(null);

  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? null);
  const [signatureModalVisible, setSignatureModalVisible] = useState<boolean>(false);
  const [signatureData, setSignatureData] = useState<string | null>(null);
  const [pinVerifying, setPinVerifying] = useState<boolean>(false);
  const signaturePadRef = useRef<LoanSignaturePadHandle>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);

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
    setSignatureData(null);
    setErrorMessage(null);
    signaturePadRef.current?.clear();
    setSignatureModalVisible(true);
  };

  const handleSignatureConfirmed = async () => {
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
  };

  const handlePinChange = (val: string) => {
    const cleaned = val.replace(/[^0-9]/g, '').slice(0, 6);
    setPin(cleaned);
    if (cleaned.length === 6) {
      Keyboard.dismiss();
      void handleExecuteInvestment(cleaned);
    }
  };

  const handleExecuteInvestment = async (pinValue: string) => {
    if (submitting || pinVerifying || !signatureData) return;
    if (!loanId) {
      setErrorMessage(t('ui.investor.loanNotFound'));
      return;
    }

    setPinVerifying(true);
    setSubmitting(true);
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
      let currentOtp: string;
      try {
        currentOtp = generateSmartOtp(credential);
      } catch {
        smartOtpSetupMessage = t('ui.investor.smartOtpGenerationFailed');
        throw new Error(smartOtpSetupMessage);
      }
      if (!/^\d{6}$/.test(currentOtp)) {
        smartOtpSetupMessage = t('ui.investor.smartOtpGenerationFailed');
        throw new Error(smartOtpSetupMessage);
      }
      const investment = await financeApi.createInvestment(
        loanId,
        investmentAmount,
        currentOtp,
        pinValue,
        'HANDWRITTEN',
        sourceSavingsAccountId,
        idempotencyKey,
        signatureData,
      );

      setPin('');
      setPinModalVisible(false);
      setSignatureData(null);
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
      setSubmitting(false);
    }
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
        <View style={[styles.summaryCard, { borderBottomColor: isDark ? '#374151' : '#E5E7EB' }]}>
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
            <AppText style={[styles.infoValue, { color: '#10B981', fontWeight: '700' }]}>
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

        <TouchableOpacity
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
            {agreed ? <Check color="#FFFFFF" size={9} strokeWidth={3} /> : null}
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

        <View style={{ paddingHorizontal: 16, marginTop: 14 }}>
          <TouchableOpacity
            activeOpacity={0.8}
            disabled={!agreed}
            onPress={handleConfirmPress}
            style={[
              styles.confirmButton,
              { backgroundColor: theme.primary, opacity: agreed ? 1 : 0.4 },
            ]}
          >
            <AppText style={styles.confirmButtonText}>{t('ui.investor.investmentSigningButton')}</AppText>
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
                <LockKeyhole color={theme.foreground} size={22} />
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

            <AppText style={[styles.pinGuideText, { color: theme.mutedForeground }]}>
              {t('ui.investor.pinGuide')}
            </AppText>
          </View>
        </View>
      </Modal>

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
                <PenTool color={theme.primary} size={18} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={[styles.signatureTitle, { color: theme.foreground }]}>
                  {t('ui.investor.signatureTitle')}
                </AppText>
                <AppText style={[styles.signatureSubtitle, { color: theme.mutedForeground }]}>
                  {t('ui.investor.signatureSubtitle')}
                </AppText>
              </View>
              <TouchableOpacity onPress={() => setSignatureModalVisible(false)} style={styles.closeBtn}>
                <X color={theme.mutedForeground} size={20} />
              </TouchableOpacity>
            </View>

            <LoanSignaturePad
              backgroundColor={theme.input}
              borderColor={theme.border}
              placeholder={t('ui.investor.signaturePlaceholder')}
              placeholderColor={theme.mutedForeground}
              ref={signaturePadRef}
              strokeColor={theme.foreground}
            />

            {errorMessage ? (
              <AppText color="destructive" style={styles.signatureError}>
                {errorMessage}
              </AppText>
            ) : null}

            <View style={styles.signatureActions}>
              <TouchableOpacity
                onPress={() => setSignatureModalVisible(false)}
                style={[styles.signatureCancelButton, { backgroundColor: theme.input }]}
              >
                <AppText style={[styles.signatureCancelText, { color: theme.foreground }]}>
                  {t('ui.common.cancel')}
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={submitting}
                onPress={() => void handleSignatureConfirmed()}
                style={[styles.signatureConfirmButton, { backgroundColor: theme.primary }]}
              >
                <AppText style={styles.signatureConfirmText}>
                  {t('ui.investor.signatureContinue')}
                </AppText>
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
    paddingHorizontal: 16,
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
    fontSize: 13,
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
    paddingHorizontal: 0,
    paddingTop: 0,
    gap: 10,
    paddingBottom: 24,
  },

  summaryCard: {
    width: '100%',
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  cardHeading: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 10,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 12,
  },
  infoLabel: {
    fontSize: 11.5,
    fontWeight: '500',
    flexShrink: 0,
  },
  infoValue: {
    fontSize: 12,
    fontWeight: '700',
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
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  totalValue: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },

  agreementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingHorizontal: 16,
  },
  checkboxBox: {
    width: 14,
    height: 14,
    borderRadius: 3.5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agreementText: {
    flex: 1,
    fontSize: 9.5,
    lineHeight: 13,
  },
  agreementHighlight: {
    fontSize: 9.5,
    fontWeight: '700',
  },

  confirmButton: {
    height: 50,
    minHeight: 50,
    width: '100%',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButtonText: {
    color: '#FFFFFF',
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
    fontSize: 13,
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
    gap: 10,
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
    fontSize: 13.5,
    fontWeight: '700',
  },
  pinGuideText: {
    fontSize: 12,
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
    borderRadius: 24,
    padding: 18,
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 8,
  },
  signatureTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
    fontWeight: '800',
  },
  signatureSubtitle: {
    fontSize: 11.5,
    marginTop: 3,
  },
  signatureError: {
    fontSize: 12.5,
    textAlign: 'center',
  },
  signatureActions: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  signatureCancelButton: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signatureCancelText: {
    fontSize: 14,
    fontWeight: '700',
  },
  signatureConfirmButton: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signatureConfirmText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
