import { useCallback, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Eye, EyeOff, Info, Landmark } from 'lucide-react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, ErrorState, InfoCard, LoadingState, StatusBadge } from '@/components/finance/finance-ui';
import { apiErrorMessage, financeApi, useFinanceResource, type ApiBankAccount } from '@/features/finance/api/finance.api';
import { useI18n } from '@/i18n/i18n-provider';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing, typography } from '@/theme/tokens';

function accountStatusLabel(status: string, activeLabel: string) {
  return status.toUpperCase() === 'ACTIVE' ? activeLabel : status;
}

function formatAvailableBalance(value: number) {
  return `${new Intl.NumberFormat('vi-VN').format(Math.abs(value))} ₫`;
}

function AccountRow({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={{ alignItems: 'center', borderBottomColor: theme.border, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm }}>
      <AppText color="mutedForeground" variant="body">{label}</AppText>
      <AppText style={{ flex: 1, fontWeight: '600', marginLeft: spacing.md, textAlign: 'right' }} variant="bodyStrong">{value}</AppText>
    </View>
  );
}

function LinkedAccountCard({ account, showBalance, onToggleBalance }: { account: ApiBankAccount; showBalance: boolean; onToggleBalance: () => void }) {
  const theme = useTheme();
  const { t } = useI18n();
  const status = accountStatusLabel(account.status, t('banking.active'));

  return (
    <>
      <InfoCard style={{ gap: spacing.lg }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ alignItems: 'center', backgroundColor: theme.primaryLight, borderRadius: radii.md, height: 44, justifyContent: 'center', width: 44 }}>
            <Landmark color={theme.primary} size={24} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText style={{ fontSize: typography.fontSize.lg, fontWeight: '800' }} variant="bodyStrong">{account.bankName}</AppText>
            <AppText color="mutedForeground" variant="caption">{t('banking.paymentAccount')}</AppText>
          </View>
          <StatusBadge label={status} tone={account.status.toUpperCase() === 'ACTIVE' ? 'success' : 'warning'} />
        </View>

        <View style={{ backgroundColor: theme.primaryLight, borderRadius: radii.md, gap: spacing.xs, padding: spacing.md }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText color="mutedForeground" variant="caption">{t('banking.availableBalance')}</AppText>
            <Pressable accessibilityLabel={showBalance ? t('banking.hideBalance') : t('banking.showBalance')} hitSlop={8} onPress={onToggleBalance}>
              {showBalance ? <Eye color={theme.mutedForeground} size={18} /> : <EyeOff color={theme.mutedForeground} size={18} />}
            </Pressable>
          </View>
          <AppText style={{ color: theme.primary, fontSize: 28, fontWeight: '800' }}>
            {showBalance ? formatAvailableBalance(account.availableBalance) : '•••••• ₫'}
          </AppText>
        </View>

        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText color="mutedForeground" variant="caption">{t('banking.accountNumber')}</AppText>
          <AppText style={{ fontSize: typography.fontSize.lg, fontWeight: '700', letterSpacing: 1 }}>{account.accountNoMasked}</AppText>
        </View>

        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText color="mutedForeground" variant="caption">{t('banking.currency')}</AppText>
          <AppText style={{ fontWeight: '700' }} variant="bodyStrong">{account.currency}</AppText>
        </View>
      </InfoCard>

      <InfoCard>
        <AppText variant="bodyStrong">{t('banking.accountInformation')}</AppText>
        <View>
          <AccountRow label={t('banking.bank')} value={account.bankName} />
          <AccountRow label={t('banking.accountType')} value={t('banking.paymentAccount')} />
          <AccountRow label={t('banking.accountNumber')} value={account.accountNoMasked} />
          <AccountRow label={t('banking.currency')} value={account.currency} />
          <AccountRow label={t('banking.status')} value={status} />
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm }}>
            <AppText color="mutedForeground" variant="body">{t('banking.defaultAccount')}</AppText>
            <AppText style={{ fontWeight: '600' }} variant="bodyStrong">{account.isDefault ? t('banking.yes') : t('banking.no')}</AppText>
          </View>
        </View>
      </InfoCard>
    </>
  );
}

export function LinkedBankAccountScreen() {
  const theme = useTheme();
  const { t } = useI18n();
  const accounts = useFinanceResource(useCallback(() => financeApi.bankAccounts(), []));
  const banks = useFinanceResource(useCallback(() => financeApi.supportedBanks(), []));
  const [linking, setLinking] = useState(false);
  const [showBalance, setShowBalance] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const linkedAccounts = accounts.data?.accounts ?? [];
  const bank = banks.data?.find((item) => item.available);

  const submitLink = () => {
    if (!bank || linking) return;
    setLinking(true);
    setError(null);
    void financeApi.linkBankAccount(bank.code)
      .then(() => accounts.reload())
      .catch(setError)
      .finally(() => setLinking(false));
  };

  const confirmLink = () => {
    if (!bank || linking) return;
    Alert.alert(
      t('banking.linkConfirmTitle'),
      t('banking.linkConfirmMessage'),
      [
        { text: t('banking.cancel'), style: 'cancel' },
        { text: t('banking.confirmLink'), onPress: submitLink },
      ],
    );
  };

  const hasError = accounts.error || banks.error || error;

  return (
    <AppScreen backHref="/profile" subtitle={t('banking.subtitle')} title={t('banking.title')}>
      {accounts.loading || banks.loading ? <LoadingState label={t('banking.loading')} /> : null}
      {hasError ? <ErrorState message={apiErrorMessage(accounts.error ?? banks.error ?? error)} onRetry={accounts.reload} /> : null}

      {!accounts.loading && !accounts.error && !hasError && linkedAccounts.length === 0 ? (
        <InfoCard style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
          <Landmark color={theme.primary} size={42} />
          <AppText style={{ fontSize: typography.fontSize.lg, textAlign: 'center' }} variant="bodyStrong">{t('banking.unlinkedTitle')}</AppText>
          <AppText color="mutedForeground" style={{ textAlign: 'center' }} variant="body">{t('banking.unlinkedDescription')}</AppText>
          <AppButton disabled={linking || !bank} loading={linking} onPress={confirmLink} style={{ marginTop: spacing.xs, width: '100%' }}>
            {t('banking.linkBank')}
          </AppButton>
        </InfoCard>
      ) : null}

      {!hasError && linkedAccounts.map((account) => (
        <LinkedAccountCard key={account.id} account={account} onToggleBalance={() => setShowBalance((value) => !value)} showBalance={showBalance} />
      ))}

      {!hasError && linkedAccounts.length > 0 ? (
        <InfoCard style={{ backgroundColor: theme.input }}>
          <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm }}>
            <Info color={theme.info} size={19} />
            <View style={{ flex: 1, gap: spacing.xs }}>
              <AppText variant="bodyStrong">{t('banking.simulatedAccount')}</AppText>
              <AppText color="mutedForeground" variant="caption">{t('banking.simulationDisclaimer')}</AppText>
            </View>
          </View>
        </InfoCard>
      ) : null}

      {!hasError && linkedAccounts.length === 0 && !accounts.loading && !banks.loading ? (
        <InfoCard style={{ backgroundColor: theme.input }}>
          <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm }}>
            <Info color={theme.info} size={19} />
            <AppText color="mutedForeground" style={{ flex: 1 }} variant="caption">{t('banking.simulationDisclaimer')}</AppText>
          </View>
        </InfoCard>
      ) : null}

      {linking ? <LoadingState label={t('banking.linking')} /> : null}
    </AppScreen>
  );
}
