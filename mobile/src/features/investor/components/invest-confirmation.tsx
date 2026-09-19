import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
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
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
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

  const [smartOtp, setSmartOtp] = useState<string>('');
  const [otpModalVisible, setOtpModalVisible] = useState<boolean>(false);
  const [otpTimer, setOtpTimer] = useState<number>(30);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const otpInputRef = useRef<TextInput>(null);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (otpModalVisible && otpTimer > 0) {
      interval = setInterval(() => {
        setOtpTimer((prev) => {
          return Math.max(0, prev - 1);
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [otpModalVisible, otpTimer]);

  useEffect(() => {
    if (!otpModalVisible) return;
    const timeout = setTimeout(() => otpInputRef.current?.focus(), 80);
    return () => clearTimeout(timeout);
  }, [otpModalVisible]);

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

  const handleClosePinModal = () => {
    Keyboard.dismiss();
    setPinModalVisible(false);
    setKeyboardHeight(0);
  };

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
    setPinModalVisible(true);
    setTimeout(() => {
      pinInputRef.current?.focus();
    }, 120);
  };

  const handlePinChange = (val: string) => {
    const cleaned = val.replace(/[^0-9]/g, '').slice(0, 6);
    setPin(cleaned);
    if (cleaned.length === 6) {
      Keyboard.dismiss();
      setTimeout(() => {
        setPinModalVisible(false);
        setKeyboardHeight(0);
        setSmartOtp('');
        setOtpTimer(30);
        setErrorMessage(null);
        setOtpModalVisible(true);
      }, 250);
    }
  };

  const handleExecuteInvestment = async () => {
    if (otpTimer <= 0 || !/^\d{6}$/.test(smartOtp)) {
      setErrorMessage(t('ui.investor.invalidOtp'));
      return;
    }

    if (!loanId) {
      setErrorMessage(t('ui.investor.loanNotFound'));
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const investment = await financeApi.createInvestment(
        loanId,
        investmentAmount,
        smartOtp,
        pin,
        'SMART_OTP',
        sourceSavingsAccountId,
        idempotencyKey,
      );

      setPin('');
      setOtpModalVisible(false);
      router.replace({
        pathname: '/(app)/investments/contract',
        params: {
          loanId,
          quantity: String(quantity),
          amount: String(investmentAmount),
          investmentId: investment.id,
        },
      });
    } catch {
      setErrorMessage(t('ui.investor.investmentFailed'));
    } finally {
      setSubmitting(false);
    }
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
            <AppText style={styles.confirmButtonText}>{t('ui.investor.otpConfirmButton')}</AppText>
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
        animationType="fade"
        navigationBarTranslucent
        onRequestClose={() => setOtpModalVisible(false)}
        statusBarTranslucent
        transparent
        visible={otpModalVisible}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={0}
          style={styles.otpKeyboardAvoidingView}
        >
          <View
            style={[
              styles.otpModalBackdrop,
              {
                paddingTop: insets.top,
                paddingBottom: insets.bottom,
              },
            ]}
          >
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                setOtpModalVisible(false);
              }}
              style={StyleSheet.absoluteFill}
            />
            <ScrollView
              bounces={false}
              contentContainerStyle={styles.otpModalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={styles.otpModalScroll}
            >
              <Pressable style={[styles.otpCard, { backgroundColor: theme.surface }]}>
            <View style={[styles.otpHeaderBar, { backgroundColor: theme.primary }]}>
              <View style={styles.otpHeaderLeft}>
                <View style={styles.otpShieldBox}>
                  <ShieldCheck color="#FFFFFF" size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.otpHeaderTitle}>
                    {t('ui.investor.otpHeader')}
                  </AppText>
                  <AppText numberOfLines={1} style={styles.otpHeaderSub}>
                    {t('ui.investor.otpHeaderSubtitle', { amount: formatVnd(investmentAmount, locale) })}
                  </AppText>
                </View>
              </View>

              <View style={styles.otpTimerBadge}>
                <AppText style={styles.otpTimerBadgeText}>
                  {otpTimer}
                </AppText>
              </View>
            </View>

            <View style={styles.otpBody}>
              <View style={[styles.autoFillPill, { backgroundColor: theme.input }]}>
                <Zap color={theme.foreground} size={13} />
                <AppText style={[styles.autoFillText, { color: theme.foreground }]}>
                  {t('ui.investor.otpHint')}
                </AppText>
              </View>

              <AppText style={[styles.otpActionLabel, { color: theme.mutedForeground }]}>
                {t('ui.investor.otpAction')}
              </AppText>

              <TextInput
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="number-pad"
                maxLength={6}
                onChangeText={(value) => {
                  setSmartOtp(value.replace(/\D/g, '').slice(0, 6));
                  setErrorMessage(null);
                }}
                ref={otpInputRef}
                secureTextEntry
                style={[styles.otpInput, { borderColor: theme.border, color: theme.foreground }]}
                value={smartOtp}
              />

              <View style={styles.otpDigitsRow}>
                {Array.from({ length: 6 }, (_, idx) => smartOtp[idx] ?? '').map((digit, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.otpDigitBox,
                      {
                        backgroundColor: theme.surface,
                        borderColor: idx === smartOtp.length ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <AppText style={[styles.otpDigitText, { color: theme.foreground }]}>
                      {digit}
                    </AppText>
                  </View>
                ))}
              </View>

              <View style={[styles.otpProgressTrack, { backgroundColor: theme.border }]}>
                <View
                  style={[
                    styles.otpProgressFill,
                    {
                      backgroundColor: theme.primary,
                      width: `${(otpTimer / 30) * 100}%`,
                    },
                  ]}
                />
              </View>

              <AppText style={[styles.otpTimerText, { color: theme.mutedForeground }]}>
                {t('ui.investor.otpExpires', { seconds: otpTimer })}
              </AppText>

              {errorMessage ? (
                <AppText color="destructive" style={{ fontSize: 12.5, textAlign: 'center', marginTop: 8 }}>
                  {errorMessage}
                </AppText>
              ) : null}

              <View style={styles.otpActionButtons}>
                <TouchableOpacity
                  onPress={() => setOtpModalVisible(false)}
                  style={[styles.otpCancelBtn, { backgroundColor: theme.input }]}
                >
                  <AppText style={[styles.otpCancelText, { color: theme.foreground }]}>
                    {t('ui.investor.otpCancel')}
                  </AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={submitting}
                  onPress={() => void handleExecuteInvestment()}
                  style={[styles.otpConfirmBtn, { backgroundColor: theme.primary }]}
                >
                  <AppText style={styles.otpConfirmText}>
                    {t('ui.common.confirm')}
                  </AppText>
                </TouchableOpacity>
              </View>
            </View>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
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
    height: 44,
    width: '100%',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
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

  otpKeyboardAvoidingView: {
    flex: 1,
  },
  otpModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  otpModalScroll: {
    width: '100%',
  },
  otpModalScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 20,
  },
  otpCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
  otpHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 10,
  },
  otpHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  otpShieldBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpHeaderTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  otpHeaderSub: {
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.85)',
    marginTop: 1,
  },
  otpTimerBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpTimerBadgeText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#193B32',
  },
  otpBody: {
    padding: 20,
    alignItems: 'center',
  },
  autoFillPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginBottom: 14,
  },
  autoFillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  otpActionLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 14,
  },
  otpInput: {
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 16,
    fontWeight: '700',
    height: 44,
    letterSpacing: 4,
    marginBottom: 14,
    paddingHorizontal: 12,
    textAlign: 'center',
    width: '100%',
  },
  otpDigitsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
  },
  otpDigitBox: {
    width: 44,
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpDigitText: {
    fontSize: 20,
    fontWeight: '800',
  },
  otpProgressTrack: {
    height: 3.5,
    borderRadius: 2,
    width: '100%',
    marginTop: 18,
    overflow: 'hidden',
  },
  otpProgressFill: {
    height: '100%',
  },
  otpTimerText: {
    fontSize: 11.5,
    marginTop: 6,
  },
  otpActionButtons: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginTop: 20,
  },
  otpCancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpCancelText: {
    fontSize: 14,
    fontWeight: '700',
  },
  otpConfirmBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpConfirmText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
