import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
Alert,
KeyboardAvoidingView,
Platform,
ScrollView,
StyleSheet,
Text,
TextInput,
TouchableOpacity,
View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
AlertCircle,
CircleX,
ShieldCheck,
UserRound,
Wallet,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { AppButton } from '@/components/ui/app-button';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { GradientHeader } from '@/components/navigation/app-header';
import {
financeApi,
useFinanceResource,
} from '@/features/finance/api/finance.api';
import { getAiScoringDetails } from '@/features/finance/utils/ai-scoring';
import { getInvestmentAmountSuggestions } from './investment-amount-suggestions';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';
import type { Locale } from '@/i18n/types';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';

function parseVndDigits(text: string): number {
  const digits = text.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

function formatVndNumber(val: number, locale: Locale): string {
  if (!val || val <= 0) return '';
  return new Intl.NumberFormat(locale === 'vi' ? 'vi-VN' : 'en-US').format(val);
}

export function InvestAmountScreen() {
  const router = useRouter();
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const theme = useTheme();
  const { isDark } = useAppTheme();
  const { locale, t } = useI18n();
  const insets = useSafeAreaInsets();

  const [amountText, setAmountText] = useState<string>('');
  const initializedLoanId = useRef<string | null>(null);
  const [isFocused, setIsFocused] = useState<boolean>(false);

  // ── Security prerequisites gate ─────────────────────────────
  useEffect(() => {
    let active = true;
    accountSecurityApi.getStatus().then((status) => {
      if (!active) return;
      if (!status.transactionPinConfigured) {
        Alert.alert(
          'Thiết lập mã PIN giao dịch',
          'Bạn cần thiết lập mã PIN giao dịch trước khi đầu tư.',
          [
            { text: 'Quay lại', style: 'cancel', onPress: () => router.back() },
            { text: 'Thiết lập ngay', onPress: () => { router.back(); router.push('/(app)/settings/security' as any); } },
          ],
          { cancelable: false },
        );
        return;
      }
      if (!status.smartOtpEnabled) {
        Alert.alert(
          'Kích hoạt Smart OTP',
          'Bạn cần kích hoạt Smart OTP trước khi đầu tư.',
          [
            { text: 'Quay lại', style: 'cancel', onPress: () => router.back() },
            { text: 'Kích hoạt ngay', onPress: () => { router.back(); router.push('/(app)/settings/smart-otp' as any); } },
          ],
          { cancelable: false },
        );
      }
    }).catch(() => { /* silent – let the flow continue; backend will enforce */ });
    return () => { active = false; };
  }, [router]);

  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const constraintsResource = useFinanceResource(
    useCallback(() => financeApi.investmentConstraints(), []),
  );
  const currentLoan = useMemo(() => {
    return resource.data?.find((item) => item.id === loanId) ?? null;
  }, [resource.data, loanId]);

  const bankAccountsResource = useFinanceResource(useCallback(() => financeApi.bankAccounts(), []));
  const walletBalance = useMemo(() => {
    const accounts = bankAccountsResource.data?.accounts;
    if (!accounts || accounts.length === 0) return 0;
    const defaultAcc = accounts.find((a) => a.isDefault) ?? accounts[0];
    return typeof defaultAcc.availableBalance === 'number' ? defaultAcc.availableBalance : 0;
  }, [bankAccountsResource.data]);

  const investmentConstraints = constraintsResource.data;
  const unitStep = investmentConstraints?.inMultiplesOf ?? 0;
  const minimumInvestment = investmentConstraints?.minimum ?? 0;

  const loanAmount = currentLoan ? Number(currentLoan.amount) : 0;
  const fundedAmount = currentLoan ? Number(currentLoan.fundedAmount || 0) : 0;
  const annualRate = currentLoan ? Number(currentLoan.annualInterestRate) : 0;
  const termMonths = currentLoan?.termMonths ?? 0;
  const purpose = currentLoan?.purpose || t('ui.common.unknown');
  const borrowerName = currentLoan?.borrowerName || t('ui.common.unknown');
  const loanCode = currentLoan ? `#${currentLoan.id.slice(-4).toUpperCase()}` : t('ui.common.unknown');

  // Hạn mức và tiến độ gọi vốn
  const remainingLoanAmount = Math.max(0, loanAmount - fundedAmount);
  const maxAllowedAmount = Math.min(remainingLoanAmount, walletBalance);
  const maxInvestableAmount = unitStep > 0
    ? Math.floor(maxAllowedAmount / unitStep) * unitStep
    : 0;
  const maxInputAmount = maxInvestableAmount > 0
    ? maxInvestableAmount
    : 0;
  const fundingPercent = loanAmount > 0
    ? Math.min(100, Math.round((fundedAmount / loanAmount) * 100))
    : 0;

  useEffect(() => {
    if (!currentLoan) return;

    const defaultAmount = maxInputAmount;

    // Khởi tạo lại khi đổi khoản vay. Nếu số dư/tiền còn lại giảm sau khi
    if (initializedLoanId.current !== loanId) {
      initializedLoanId.current = loanId ?? null;
      setAmountText(formatVndNumber(defaultAmount, locale));
      return;
    }

    setAmountText((current) => {
      const currentAmount = parseVndDigits(current);
      return currentAmount > maxInputAmount
        ? formatVndNumber(defaultAmount, locale)
        : current;
    });
  }, [currentLoan, loanId, maxInputAmount]);

  const numericAmount = useMemo(() => parseVndDigits(amountText), [amountText]);

  // Tính lợi nhuận ước tính (Cập nhật Real-time)
  const estimatedProfit = useMemo(() => {
    if (numericAmount <= 0) return 0;
    return Math.round(numericAmount * (annualRate / 100) * (termMonths / 12));
  }, [numericAmount, annualRate, termMonths]);

  const validationError = useMemo(() => {
    if (!amountText || numericAmount === 0) {
      return null;
    }
    if (numericAmount < minimumInvestment) {
      return t('ui.investor.minimumInvestmentError', { amount: formatVnd(minimumInvestment, locale) });
    }
    if (unitStep > 0 && numericAmount % unitStep !== 0) {
      return t('ui.investor.stepInvestmentError', { amount: formatVnd(unitStep, locale) });
    }
    if (unitStep <= 0) {
      return t('ui.common.notAvailable');
    }
    if (numericAmount > remainingLoanAmount) {
      return t('ui.investor.remainingLoanError', { amount: formatVnd(remainingLoanAmount, locale) });
    }
    if (numericAmount > walletBalance) {
      return t('ui.investor.walletBalanceError', { amount: formatVnd(walletBalance, locale) });
    }
    return null;
  }, [amountText, minimumInvestment, numericAmount, remainingLoanAmount, t, unitStep, walletBalance]);

  const isValid = Boolean(
    currentLoan &&
      investmentConstraints &&
      unitStep > 0 &&
      numericAmount >= minimumInvestment &&
      validationError === null,
  );

  const handleAmountChange = (text: string) => {
    const rawVal = parseVndDigits(text);
    if (rawVal === 0) {
      setAmountText('');
    } else {
      const cappedValue = Math.min(rawVal, maxInputAmount);
      setAmountText(formatVndNumber(cappedValue, locale));
    }
  };

  const handleClear = () => {
    setAmountText('');
  };

  const handleSetMax = () => {
    setAmountText(formatVndNumber(maxInputAmount, locale));
  };

  const suggestedAmounts = getInvestmentAmountSuggestions({
    loanAmount,
    maximum: maxInputAmount,
    minimum: minimumInvestment,
    step: unitStep,
    riskLevel: currentLoan ? getAiScoringDetails(currentLoan).riskLevel : null,
  });
  const quickChips = [
    ...suggestedAmounts.map((amount) => ({
      id: String(amount),
      label: formatVnd(amount, locale),
      action: () => setAmountText(formatVndNumber(amount, locale)),
      isMax: false,
    })),
    { id: 'set-maximum', label: t('ui.investor.max'), action: handleSetMax, isMax: true },
  ];

  const handleViewCreditScore = () => {
    router.push({
      pathname: '/(app)/profile/borrower-credit-score',
      params: {
        loanId: loanId || '',
        borrowerName: currentLoan?.borrowerName || '',
      },
    });
  };

  const handleContinue = () => {
    if (!isValid || unitStep <= 0) return;
    const quantity = Math.max(1, Math.round(numericAmount / unitStep));
    router.push({
      pathname: '/(app)/investments/preview',
      params: {
        loanId: loanId || '',
        quantity: String(quantity),
        amount: String(numericAmount),
      },
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => router.back()}
        subtitle={t('ui.investor.amountStep')}
        title={t('ui.investor.amountTitle')}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom + 24, 40) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.loanCard, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: isDark ? '#374151' : modernBankingColors.border }]}>
            <View style={styles.loanCardHeader}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <AppText style={[styles.purposeLabel, { color: theme.foreground }]}>{t('ui.investor.purpose')}</AppText>
                <AppText numberOfLines={1} style={[styles.purposeTitle, { color: theme.foreground }]}>
                  {currentLoan?.purpose || t('ui.common.unknown')}
                </AppText>
                <View style={styles.borrowerRow}>
                  <UserRound color={theme.mutedForeground} size={10} />
                  <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
                    {t('ui.investor.borrower')}<AppText style={{ fontWeight: '600', color: theme.foreground, fontSize: 13 }}>{currentLoan?.borrowerName || t('ui.common.unknown')}</AppText>
                  </AppText>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    onPress={handleViewCreditScore}
                    style={[
                      styles.creditScoreBtn,
                      {
                        backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : 'rgba(37, 99, 235, 0.08)',
                        borderColor: isDark ? 'rgba(59, 130, 246, 0.35)' : 'rgba(37, 99, 235, 0.25)',
                      },
                    ]}
                  >
                    <AppText
                      numberOfLines={1}
                      style={[
                        styles.creditScoreBtnText,
                        { color: isDark ? '#60A5FA' : '#2563EB' },
                      ]}
                    >
                      {t('ui.investor.viewCreditScore')}
                    </AppText>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.verifiedBadge}>
                <ShieldCheck color={modernBankingColors.success} size={12} />
                <AppText style={styles.verifiedText}>{t('ui.investor.loanCode', { code: loanCode })}</AppText>
              </View>
            </View>

            <View style={styles.statsRow}>
              <View style={[styles.statCol, { flex: 1.15, alignItems: 'flex-start' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.loan')}</AppText>
                <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
                  {formatVnd(loanAmount, locale)}
                </AppText>
              </View>

              <View style={[styles.statCol, { flex: 0.85, alignItems: 'center' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.interestRate')}</AppText>
                <AppText numberOfLines={1} style={[styles.statValue, { color: theme.primary }]}>
                  {t('ui.investor.annualRate', { rate: annualRate.toFixed(1) })}
                </AppText>
              </View>

              <View style={[styles.statCol, { flex: 0.75, alignItems: 'center' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.term')}</AppText>
                <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
                  {termMonths} {t('ui.common.months')}
                </AppText>
              </View>

              <View style={[styles.statCol, { flex: 1.25, alignItems: 'flex-end' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.remaining')}</AppText>
                <AppText numberOfLines={1} style={[styles.statValue, { color: theme.success }]}>
                  {formatVnd(remainingLoanAmount, locale)}
                </AppText>
              </View>
            </View>

            <View style={styles.progressSection}>
              <View style={styles.progressLabels}>
                <AppText style={[styles.progressCountText, { color: theme.mutedForeground }]}>{t('ui.investor.fundingProgress')}</AppText>
                <AppText style={[styles.progressCountText, { color: theme.foreground, fontWeight: '700' }]}>
                  {fundingPercent}% ({formatVnd(fundedAmount, locale)} / {formatVnd(loanAmount, locale)})
                </AppText>
              </View>
              <View style={[styles.progressBarTrack, { backgroundColor: theme.border }]}>
                <View
                  style={[
                    styles.progressBarFill,
                    { width: `${Math.max(3, fundingPercent)}%`, backgroundColor: theme.primary },
                  ]}
                />
              </View>
            </View>
          </View>

          <View style={[styles.selectorCard, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: isDark ? '#374151' : modernBankingColors.border }]}>
            <View style={styles.selectorHeader}>
              <AppText style={[styles.selectorTitle, { color: theme.foreground }]}>
                {t('ui.investor.enterAmount')}
              </AppText>
              <View style={styles.walletBadge}>
                <Wallet color={theme.success} size={11} />
                <Text style={[styles.walletBadgeText, { color: theme.mutedForeground }]}>
                  {t('ui.investor.walletBalance')}
                  <Text style={{ color: theme.success, fontSize: 13, fontWeight: '400' }}>
                    {formatVnd(walletBalance, locale)}
                  </Text>
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.inputWrapper,
                {
                  backgroundColor: theme.input,
                  borderColor: validationError
                    ? modernBankingColors.error
                    : isFocused
                      ? theme.primary
                      : theme.border,
                },
              ]}
            >
              <TextInput
                keyboardType="numeric"
                onBlur={() => setIsFocused(false)}
                onChangeText={handleAmountChange}
                onFocus={() => setIsFocused(true)}
                placeholder="0"
                placeholderTextColor={theme.placeholder}
                selectionColor={theme.primary}
                style={[styles.textInput, { color: theme.foreground }]}
                value={amountText}
              />

              <View style={styles.inputAccessories}>
                {amountText.length > 0 ? (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    onPress={handleClear}
                    style={styles.clearButton}
                  >
                    <CircleX color={theme.mutedForeground} size={16} />
                  </TouchableOpacity>
                ) : null}

                <View style={[styles.currencyBadge, { backgroundColor: `${theme.primary}15` }]}>
                  <AppText style={[styles.currencyText, { color: theme.primary }]}>₫</AppText>
                </View>
              </View>
            </View>

            <View style={styles.messageContainer}>
              {validationError ? (
                <View style={styles.errorRow}>
                  <AlertCircle color={modernBankingColors.error} size={13} />
                  <AppText style={styles.errorText}>{validationError}</AppText>
                </View>
              ) : (
                <AppText style={[styles.subLabel, { color: theme.mutedForeground }]}>
                  {unitStep > 0
                    ? t('ui.investor.investmentRule', { amount: formatVnd(unitStep, locale) })
                    : t('ui.investor.loadingRule')}
                </AppText>
              )}
            </View>

            <View style={styles.quickRow}>
              {quickChips.map((chip) => (
                <TouchableOpacity
                  key={chip.id}
                  activeOpacity={0.7}
                  onPress={chip.action}
                  style={[
                    styles.quickChip,
                    { backgroundColor: theme.input, borderColor: theme.border },
                  ]}
                >
                  <AppText
                    numberOfLines={1}
                    style={[
                      styles.quickChipText,
                      {
                        color: chip.isMax ? theme.primary : theme.foreground,
                        fontWeight: chip.isMax ? '700' : '600',
                      },
                    ]}
                  >
                    {chip.label}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={[styles.summaryCard, { backgroundColor: `${theme.primary}08`, borderColor: `${theme.primary}20` }]}>
            <View style={styles.summaryRow}>
              <AppText style={[styles.summaryLabel, { color: theme.mutedForeground }]}>
                {t('ui.investor.investmentAmount')}
              </AppText>
              <AppText style={[styles.summaryValue, { color: theme.foreground }]}>
                {formatVnd(numericAmount, locale)}
              </AppText>
            </View>

            <View style={styles.summaryRow}>
              <AppText style={[styles.summaryLabel, { color: theme.mutedForeground }]}>
                {t('ui.investor.estimatedProfit', { rate: annualRate })}
              </AppText>
              <AppText style={[styles.summaryProfitValue, { color: modernBankingColors.success }]}>
                +{formatVnd(estimatedProfit, locale)}
              </AppText>
            </View>
          </View>

          <View style={styles.footerWrap}>
            <AppButton
              disabled={!isValid}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              onPress={handleContinue}
              style={styles.continueButton}
              textStyle={styles.continueButtonText}
            >
              {t('ui.investor.continueStep', { step: 2 })}
            </AppButton>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    alignSelf: 'center',
    gap: 0,
    maxWidth: 520,
    paddingBottom: 32,
    paddingHorizontal: cardLayout.gutter,
    paddingTop: 8,
    width: '100%',
  },
  loanCard: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
    width: '100%',
  },
  loanCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  purposeLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
    textTransform: 'uppercase',
    marginBottom: 1,
  },
  microLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: 1,
  },
  purposeTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  borrowerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 1.5,
  },
  borrowerNameText: {
    fontSize: 14,
    fontWeight: '500',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: modernBankingColors.successBackground,
  },
  verifiedText: {
    fontSize: 12,
    fontWeight: '600',
    color: modernBankingColors.success,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  statCol: {
    flex: 1,
  },
  statValue: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  progressSection: {
    marginTop: 8,
  },
  progressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  progressCountText: {
    fontSize: 13,
    fontWeight: '500',
  },
  progressBarTrack: {
    height: 5,
    borderRadius: 2.5,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 1.5,
  },
  selectorCard: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
    width: '100%',
  },
  selectorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  selectorTitle: {
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 0.2,
    textTransform: 'uppercase',
  },
  walletBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  walletBadgeText: {
    fontSize: 13,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 8 : 4,
    height: 48,
    marginTop: 10,
  },
  textInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
    padding: 0,
  },
  inputAccessories: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  clearButton: {
    padding: 2,
  },
  currencyBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  currencyText: {
    fontSize: 14,
    fontWeight: '700',
  },
  messageContainer: {
    marginTop: 6,
    minHeight: 18,
    justifyContent: 'center',
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: modernBankingColors.error,
  },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
  },
  quickChip: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 2,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChipText: {
    fontSize: 14,
    letterSpacing: -0.2,
  },
  summaryCard: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 8,
    marginTop: 10,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  summaryProfitValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  footerWrap: {
    marginTop: 14,
  },
  continueButton: {
    height: 48,
    minHeight: 48,
    width: '100%',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueButtonText: {
    color: modernBankingColors.white,
    fontSize: 15,
    fontWeight: '700',
    includeFontPadding: false,
  },
  creditScoreBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 0.8,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 6,
  },
  creditScoreBtnText: {
    fontSize: 12,
    fontWeight: '600',
  }
});
