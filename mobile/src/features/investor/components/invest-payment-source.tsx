import React, { useState, useMemo, useCallback } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  CheckCircle2,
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

export function InvestPaymentSourceScreen() {
  const router = useRouter();
  const {
    loanId,
    quantity: quantityParam,
    amount: amountParam,
  } = useLocalSearchParams<{
    loanId?: string;
    quantity?: string;
    amount?: string;
  }>();

  const theme = useTheme();
  const { t } = useI18n();
  const constraints = useFinanceResource(
    useCallback(() => financeApi.investmentConstraints(), []),
  );
  const unitStep = constraints.data?.inMultiplesOf ?? 0;
  const investmentAmount = amountParam
    ? Math.max(0, Number(amountParam))
    : unitStep > 0 ? Math.max(0, Number(quantityParam) || 0) * unitStep : 0;
  const quantity = unitStep > 0
    ? Math.max(0, Math.round(investmentAmount / unitStep))
    : 0;

  const accounts = useFinanceResource(useCallback(() => financeApi.bankAccounts(), []));
  const linkedAccounts = accounts.data?.accounts ?? [];
  const [selectedWalletId, setSelectedWalletId] = useState<string | null>(null);
  const selectedAccount = useMemo(
    () =>
      linkedAccounts.find((account) => account.id === selectedWalletId) ??
      linkedAccounts.find((account) => account.isDefault) ??
      linkedAccounts[0] ??
      null,
    [linkedAccounts, selectedWalletId],
  );
  // A checkout retry keeps the same key, while changing loan/amount starts a
  // new investment intent and cannot accidentally reuse another investment's
  // server-side idempotency binding.
  const idempotencyKey = useMemo(
    () => `mobile-investment-${loanId ?? 'unknown'}-${investmentAmount}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    [loanId, investmentAmount],
  );

  const walletBalance = selectedAccount?.availableBalance ?? 0;
  const isSufficient = Boolean(selectedAccount) && walletBalance >= investmentAmount;
  const walletAccountNumber = selectedAccount?.accountNoMasked ?? t('ui.common.notAvailable');

  const handleContinue = () => {
    if (!selectedAccount || unitStep <= 0 || investmentAmount <= 0) {
      Alert.alert(t('ui.investor.noSourceAccount'), t('ui.investor.noSourceAccountMessage'));
      return;
    }
    if (!isSufficient) {
      Alert.alert(t('ui.investor.insufficientBalanceTitle'), t('ui.investor.paymentBalanceMessage'));
      return;
    }
    router.push({
      pathname: '/(app)/investments/confirmation',
      params: {
        loanId: loanId || '',
        quantity: String(quantity),
        amount: String(investmentAmount),
        idempotencyKey,
        sourceSavingsAccountId: selectedAccount.id,
      },
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => router.back()}
        subtitle={t('ui.investor.paymentStep')}
        title={t('ui.investor.paymentTitle')}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={[styles.amountCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
            {t('ui.investor.paymentAmount')}
          </AppText>
          <AppText style={[styles.amountValue, { color: theme.foreground }]}>
            {formatVnd(investmentAmount)}
          </AppText>
          <AppText style={[styles.amountSub, { color: theme.mutedForeground }]}>
            {t('ui.investor.investmentSize', { quantity, code: loanId?.slice(-4).toUpperCase() || '—' })}
          </AppText>
        </View>

        <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
          {t('ui.investor.sourceAccounts')}
        </AppText>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => selectedAccount && setSelectedWalletId(selectedAccount.id)}
          style={[
            styles.walletCard,
            {
              backgroundColor: theme.surface,
              borderColor: selectedAccount ? theme.primary : theme.border,
            },
          ]}
        >
          <View style={styles.walletLeft}>
            <View style={[styles.walletIconBox, { backgroundColor: `${theme.primary}15` }]}>
              <Wallet color={theme.primary} size={18} />
            </View>
            <View>
              <AppText style={[styles.walletName, { color: theme.foreground }]}>
                {selectedAccount?.bankName ?? t('ui.investor.mainWallet')}
              </AppText>
              <AppText style={[styles.walletAccount, { color: theme.mutedForeground }]}>
                {t('ui.investor.accountNumber', { number: walletAccountNumber })}
              </AppText>
            </View>
          </View>

          <View style={styles.walletRight}>
            <View style={styles.balanceRow}>
              <AppText style={[styles.balanceText, { color: theme.foreground }]}>
                {formatVnd(walletBalance)}
              </AppText>
              {selectedAccount ? (
                <CheckCircle2 color="#10B981" fill="#10B981" size={16} />
              ) : null}
            </View>
            <AppText
              style={[
                styles.statusSubText,
                { color: isSufficient ? '#10B981' : theme.destructive },
              ]}
            >
              {isSufficient ? t('ui.investor.enoughBalance') : t('ui.investor.insufficientBalance')}
            </AppText>
          </View>
        </TouchableOpacity>

        <AppButton
          hitSlop={8}
          onPress={handleContinue}
          style={styles.continueButton}
          textStyle={styles.continueButtonText}
        >
          {t('ui.investor.continueStep', { step: 4 })}
        </AppButton>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 12,
    gap: 10,
    paddingBottom: 24,
  },

  amountCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  microLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  amountValue: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  amountSub: {
    fontSize: 10.5,
    fontWeight: '500',
    marginTop: 2,
  },

  sectionTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 4,
    paddingHorizontal: 2,
  },

  walletCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  walletLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  walletIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletName: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  walletAccount: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 1,
  },
  walletRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  balanceText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  statusSubText: {
    fontSize: 9.5,
    fontWeight: '600',
  },

  continueButton: {
    alignSelf: 'center',
    height: 44,
    minHeight: 44,
    width: '94%',
    borderRadius: 9,
    paddingHorizontal: 16,
    marginTop: 8,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.1,
    shadowRadius: 2.5,
    elevation: 2.5,
  },
  continueButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
