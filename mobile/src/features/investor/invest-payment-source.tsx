import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useState, useMemo, useCallback } from 'react';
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
import { useAppTheme } from '@/theme/theme-provider';
import { GradientHeader } from '@/components/navigation/app-header';
import {
financeApi,
useFinanceResource,
} from '@/features/finance/api/finance.api';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  const { isDark } = useAppTheme();
  const { locale, t } = useI18n();
  const insets = useSafeAreaInsets();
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
  const [selectedWalletId, setSelectedWalletId] = useState<string | null>(null);
  const selectedAccount = useMemo(() => {
    const list = accounts.data?.accounts ?? [];
    return (
      list.find((account) => account.id === selectedWalletId) ??
      list.find((account) => account.isDefault) ??
      list[0] ??
      null
    );
  }, [accounts.data?.accounts, selectedWalletId]);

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
    const idempotencyKey = `mobile-investment-${loanId ?? 'unknown'}-${investmentAmount}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => router.back()}
        subtitle={t('ui.investor.paymentStep')}
        title={t('ui.investor.paymentTitle')}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 24, 40) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.paymentCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.timelineStep}>
            <View style={[styles.timelineLine, { backgroundColor: theme.border }]} />
            <View style={[styles.timelineMarker, { backgroundColor: theme.primary }]}>
              <AppText color="primaryForeground" variant="caption">1</AppText>
            </View>
            <View style={styles.timelineContent}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                {t('ui.investor.paymentAmount')}
              </AppText>
              <AppText style={[styles.amountValue, { color: theme.foreground }]}>
                {formatVnd(investmentAmount, locale)}
              </AppText>
              <AppText style={[styles.amountSub, { color: theme.mutedForeground }]}>
                {t('ui.investor.investmentSize', { quantity, code: loanId?.slice(-4).toUpperCase() || '—' })}
              </AppText>
            </View>
          </View>
          <View style={styles.timelineStep}>
            <View style={[styles.timelineMarker, { backgroundColor: theme.primary }]}>
              <AppText color="primaryForeground" variant="caption">2</AppText>
            </View>
            <View style={styles.timelineContent}>
              <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                {t('ui.investor.sourceAccounts')}
              </AppText>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => selectedAccount && setSelectedWalletId(selectedAccount.id)}
                style={styles.walletCard}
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
                      {formatVnd(walletBalance, locale)}
                    </AppText>
                    {selectedAccount ? (
                      <CheckCircle2 color={modernBankingColors.success} fill={modernBankingColors.success} size={16} />
                    ) : null}
                  </View>
                  <AppText
                    style={[
                      styles.statusSubText,
                      { color: isSufficient ? modernBankingColors.success : theme.destructive },
                    ]}
                  >
                    {isSufficient ? t('ui.investor.enoughBalance') : t('ui.investor.insufficientBalance')}
                  </AppText>
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={{ marginTop: 12 }}>
          <AppButton
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            onPress={handleContinue}
            style={styles.continueButton}
            textStyle={styles.continueButtonText}
          >
            {t('ui.investor.continueStep', { step: 4 })}
          </AppButton>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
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

  paymentCard: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 16,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
  },
  timelineLine: {
    position: 'absolute',
    top: 13,
    bottom: -20,
    left: 12,
    width: 2,
  },
  timelineStep: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  timelineMarker: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineContent: {
    flex: 1,
    minWidth: 0,
  },
  microLabel: {
    fontSize: 11,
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
    fontSize: 14,
    fontWeight: '400',
    marginTop: 2,
  },

  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  walletCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 6,
  },
  walletLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  walletIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletName: {
    fontSize: 14,
    fontWeight: '600',
  },
  walletAccount: {
    fontSize: 14,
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
    fontSize: 14,
    fontWeight: '600',
  },
  statusSubText: {
    fontSize: 13,
    fontWeight: '500',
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
    letterSpacing: 0.2,
  },
});
