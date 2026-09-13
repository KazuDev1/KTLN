import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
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
import { useTheme } from '@/hooks/use-theme';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';

function parseVndDigits(text: string): number {
  const digits = text.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

function formatVndNumber(val: number): string {
  if (!val || val <= 0) return '';
  return new Intl.NumberFormat('vi-VN').format(val);
}

export function InvestAmountScreen() {
  const router = useRouter();
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const theme = useTheme();
  const { t } = useI18n();

  const [amountText, setAmountText] = useState<string>('');
  const initializedLoanId = useRef<string | null>(null);
  const [isFocused, setIsFocused] = useState<boolean>(false);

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
      setAmountText(formatVndNumber(defaultAmount));
      return;
    }

    setAmountText((current) => {
      const currentAmount = parseVndDigits(current);
      return currentAmount > maxInputAmount
        ? formatVndNumber(defaultAmount)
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
      return `Investment minimum is ${formatVnd(minimumInvestment)} VND`;
    }
    if (unitStep > 0 && numericAmount % unitStep !== 0) {
      return `Investment amount must be a multiple of ${formatVnd(unitStep)} VND`;
    }
    if (unitStep <= 0) {
      return t('ui.common.notAvailable');
    }
    if (numericAmount > remainingLoanAmount) {
      return `Số tiền vượt quá số tiền kêu gọi còn lại (${formatVnd(remainingLoanAmount)})`;
    }
    if (numericAmount > walletBalance) {
      return `Số tiền vượt quá số dư ví khả dụng (${formatVnd(walletBalance)})`;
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
      setAmountText(formatVndNumber(cappedValue));
    }
  };

  const handleClear = () => {
    setAmountText('');
  };

  const handleAddQuick = (val: number) => {
    const current = parseVndDigits(amountText);
    const next = Math.min(maxInputAmount, current + val);
    setAmountText(formatVndNumber(next));
  };

  const handleSetMax = () => {
    setAmountText(formatVndNumber(maxInputAmount));
  };

  const quickChips = [
    { label: `+${formatVnd(unitStep * 5)}`, action: () => handleAddQuick(unitStep * 5) },
    { label: `+${formatVnd(unitStep * 10)}`, action: () => handleAddQuick(unitStep * 10) },
    { label: `+${formatVnd(unitStep * 20)}`, action: () => handleAddQuick(unitStep * 20) },
    { label: t('ui.investor.max'), action: handleSetMax },
  ];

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
      <StatusBar style="light" />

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
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.loanCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.loanCardHeader}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <AppText style={[styles.purposeLabel, { color: theme.foreground }]}>{t('ui.investor.purpose')}</AppText>
                <AppText numberOfLines={1} style={[styles.purposeTitle, { color: theme.foreground }]}>
                  {currentLoan?.purpose || t('ui.common.unknown')}
                </AppText>
                <View style={styles.borrowerRow}>
                  <UserRound color={theme.mutedForeground} size={10} />
                  <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
                    {t('ui.investor.borrower')}<AppText style={{ fontWeight: '600', color: theme.foreground, fontSize: 10 }}>{currentLoan?.borrowerName || t('ui.common.unknown')}</AppText>
                  </AppText>
                </View>
              </View>

              <View style={styles.verifiedBadge}>
                <ShieldCheck color="#10B981" size={12} />
                <AppText style={styles.verifiedText}>{t('ui.investor.loanCode', { code: loanCode })}</AppText>
              </View>
            </View>

            <View style={styles.statsRow}>
              <View style={[styles.statCol, { flex: 1.15, alignItems: 'flex-start' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.loan')}</AppText>
                <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
                  {formatVnd(loanAmount)}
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
                  {formatVnd(remainingLoanAmount)}
                </AppText>
              </View>
            </View>

            <View style={styles.progressSection}>
              <View style={styles.progressLabels}>
                <AppText style={[styles.progressCountText, { color: theme.mutedForeground }]}>{t('ui.investor.fundingProgress')}</AppText>
                <AppText style={[styles.progressCountText, { color: theme.foreground, fontWeight: '700' }]}>
                  {fundingPercent}% ({formatVnd(fundedAmount)} / {formatVnd(loanAmount)})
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

          <View style={[styles.selectorCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.selectorHeader}>
              <AppText style={[styles.selectorTitle, { color: theme.foreground }]}>
                {t('ui.investor.enterAmount')}
              </AppText>
              <View style={styles.walletBadge}>
                <Wallet color={theme.success} size={11} />
                <Text style={[styles.walletBadgeText, { color: theme.mutedForeground }]}>
                  {t('ui.investor.walletBalance')}
                  <Text style={{ color: theme.success, fontSize: 11, fontWeight: '400' }}>
                    {formatVnd(walletBalance)}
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
                    ? '#EF4444'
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
                  <AlertCircle color="#EF4444" size={13} />
                  <AppText style={styles.errorText}>{validationError}</AppText>
                </View>
              ) : (
                <AppText style={[styles.subLabel, { color: theme.mutedForeground }]}>
                  {unitStep > 0
                    ? t('ui.investor.investmentRule', { amount: formatVnd(unitStep) })
                    : t('ui.investor.loadingRule')}
                </AppText>
              )}
            </View>

            <View style={styles.quickRow}>
              {quickChips.map((chip) => (
                <TouchableOpacity
                  key={chip.label}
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
                        color: chip.label === 'Tối đa' ? theme.primary : theme.foreground,
                        fontWeight: chip.label === 'Tối đa' ? '700' : '600',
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
                {formatVnd(numericAmount)}
              </AppText>
            </View>

            <View style={styles.summaryRow}>
              <AppText style={[styles.summaryLabel, { color: theme.mutedForeground }]}>
                {t('ui.investor.estimatedProfit', { rate: annualRate })}
              </AppText>
              <AppText style={[styles.summaryProfitValue, { color: '#10B981' }]}>
                +{formatVnd(estimatedProfit)}
              </AppText>
            </View>
          </View>

          <AppButton
            disabled={!isValid}
            hitSlop={8}
            onPress={handleContinue}
            style={styles.continueButton}
            textStyle={styles.continueButtonText}
          >
            {t('ui.investor.continueStep', { step: 2 })}
          </AppButton>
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
    padding: 12,
    gap: 12,
    paddingBottom: 28,
  },
  loanCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  loanCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  purposeLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
    textTransform: 'uppercase',
    marginBottom: 1,
  },
  microLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: 1,
  },
  purposeTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  borrowerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 1.5,
  },
  borrowerNameText: {
    fontSize: 10,
    fontWeight: '500',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#10B98115',
  },
  verifiedText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#10B981',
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
    fontSize: 11,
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
    fontSize: 9.5,
    fontWeight: '500',
  },
  progressBarTrack: {
    height: 3,
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 1.5,
  },
  selectorCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  selectorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  selectorTitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
    textTransform: 'uppercase',
  },
  walletBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  walletBadgeText: {
    fontSize: 11,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 8 : 4,
    height: 44,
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
    fontSize: 12,
    fontWeight: '700',
  },
  messageContainer: {
    marginTop: 6,
    minHeight: 18,
    justifyContent: 'center',
  },
  subLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  errorText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#EF4444',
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
    fontSize: 10.5,
    letterSpacing: -0.2,
  },
  summaryCard: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  summaryValue: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  summaryProfitValue: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  continueButton: {
    alignSelf: 'center',
    height: 44,
    minHeight: 44,
    width: '94%',
    borderRadius: 9,
    paddingHorizontal: 16,
    marginTop: 6,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.1,
    shadowRadius: 2.5,
    elevation: 2.5,
  },
  continueButtonText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
