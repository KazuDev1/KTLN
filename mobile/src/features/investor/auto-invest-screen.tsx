import React, { useCallback } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GradientHeader } from '@/components/navigation/app-header';
import { AutoInvestActiveView } from '@/features/investor/components/AutoInvestActiveView';
import { AutoInvestNotConfigured } from '@/features/investor/components/AutoInvestNotConfigured';
import { useAppTheme } from '@/theme/theme-provider';
import { styles } from '@/styles/auto-invest-screen.styles';
import { financeApi, useFinanceResource } from '@/features/finance/api/finance.api';

export function AutoInvestScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode, theme } = useAppTheme();
  const isDark = mode === 'dark';

  const loadAutoInvest = useCallback(async () => {
    const [config, bankAccounts] = await Promise.all([
      financeApi.autoInvest(),
      financeApi.bankAccounts(),
    ]);
    return { config, bankAccounts };
  }, []);
  const { data, loading, reload } = useFinanceResource(loadAutoInvest);
  const config = data?.config;
  const termRanges = Array.isArray(config?.termRanges) ? config.termRanges : [];
  const riskLevels = Array.isArray(config?.riskLevels) ? config.riskLevels : [];
  const hasValidConfig = Boolean(
    config &&
      config.status !== 'CANCELLED' &&
      Number(config.totalBudget) >= 100_000 &&
      Number(config.perLoanAmount) >= 100_000 &&
      termRanges.length > 0 &&
      riskLevels.length > 0 &&
      Array.isArray(config.loanProductIds) &&
      config.loanProductIds.length > 0 &&
      config.mandateCode &&
      config.signedAt,
  );
  const walletAvailableBalance =
    data?.bankAccounts.accounts.find((account) => account.isDefault)?.availableBalance ?? 0;

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/home');
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={handleBack}
        subtitle="Cấu hình & Ủy quyền đầu tư"
        title="Đầu tư tự động"
      />

      {loading ? (
        <ActivityIndicator color={theme.primary} style={{ marginTop: 48 }} />
      ) : config && hasValidConfig ? (
        <AutoInvestActiveView
          config={{
            budget: Number(config.totalBudget),
            investedAmount: Number(config.activePrincipal),
            availableAmount: Math.max(
              0,
              Number(config.totalBudget) - Number(config.activePrincipal) - Number(config.reservedAmount),
            ),
            matchedLoansCount: config.matchedLoansCount,
            isPaused: config.status === 'PAUSED',
            perLoan: Number(config.perLoanAmount),
            minRate: Number(config.minInterestRate),
            maxRate: Number(config.maxInterestRate),
            terms:
              termRanges.length > 0
                ? termRanges
                    .map((range) => `${range.minMonths}-${range.maxMonths} tháng`)
                    .join(', ')
                : 'Chưa thiết lập',
            risks:
              riskLevels.length > 0
                ? riskLevels
                    .map(
                      (level) =>
                        ({ HIGH: 'Cao', LOW: 'Thấp', MEDIUM: 'Trung bình' })[
                          level
                        ],
                    )
                    .join(', ')
                : 'Chưa thiết lập',
            perBorrower: Number(config.perBorrowerLimit),
            autoReinvest: config.autoReinvest,
            eligibleAmount: Number(config.eligibleAmount),
            reservedAmount: Number(config.reservedAmount),
            walletAvailableBalance,
          }}
          onEditPress={() => router.push({
            pathname: '/investments/auto-invest-setup',
            params: { mode: 'edit' },
          })}
          onHistoryPress={() => {
            // Chuyển đến lịch sử đầu tư hoặc thông báo
          }}
          onTopUpBudget={async (input) => {
            await financeApi.topUpAutoInvest(input);
            await reload();
          }}
          onTogglePausePress={async () => {
            if (config.status === 'PAUSED') await financeApi.resumeAutoInvest();
            else await financeApi.pauseAutoInvest();
            reload();
          }}
        />
      ) : (
        <AutoInvestNotConfigured
          bottomInset={insets.bottom}
          foregroundColor={theme.foreground}
          mutedColor={theme.mutedForeground}
          onSetupPress={() => router.push('/investments/auto-invest-setup')}
          primaryColor={theme.primary}
          surfaceColor={theme.surfaceWarm}
        />
      )}
    </View>
  );
}
