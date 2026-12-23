import { estimateBorrowerSchedule } from './investment-schedule';
import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useCallback, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CircleCheck, Landmark, LockKeyhole, ShieldCheck } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '@/components/ui/app-button';
import { hasSigningAgreement, signingRoute } from '@/features/finance/utils/contract-signing';
import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import {
apiErrorMessage,
financeApi,
useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatLocaleDateTime, formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

/** Read-only receipt for the persisted investor acceptance evidence. */
export function InvestContractScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { isDark } = useAppTheme();
  const { locale, t } = useI18n();
  const insets = useSafeAreaInsets();
  const { loanId, investmentId, quantity: quantityParam, amount: amountParam } =
    useLocalSearchParams<{
      loanId?: string;
      investmentId?: string;
      quantity?: string;
      amount?: string;
    }>();

  const marketplaceResource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const investmentsResource = useFinanceResource(useCallback(() => financeApi.investments(), []));
  const constraintsResource = useFinanceResource(
    useCallback(() => financeApi.investmentConstraints(), []),
  );
  const unitAmount = constraintsResource.data?.inMultiplesOf ?? 0;
  const investmentAmount = amountParam
    ? Math.max(0, Number(amountParam))
    : quantityParam && unitAmount > 0
      ? Math.max(0, Number(quantityParam) || 0) * unitAmount
      : 0;
  const quantity = unitAmount > 0
    ? Math.max(0, Math.round(investmentAmount / unitAmount))
    : 0;
  const persistedInvestment = useMemo(
    () => investmentsResource.data?.find((item) => item.id === investmentId) ?? null,
    [investmentId, investmentsResource.data],
  );
  const currentLoan = useMemo(
    () => persistedInvestment?.loan ?? marketplaceResource.data?.find((item) => item.id === loanId) ?? null,
    [loanId, marketplaceResource.data, persistedInvestment],
  );
  const resolvedLoanId = persistedInvestment?.loanId || loanId;

  const amount = Number(persistedInvestment?.amount ?? investmentAmount);
  const purpose = currentLoan?.purpose || t('ui.common.unknown');
  const totalLoanPrincipal = currentLoan ? Number(currentLoan.amount) : 0;
  const annualRate = currentLoan ? Number(currentLoan.annualInterestRate) : 0;
  const termMonths = currentLoan?.termMonths ?? 0;
  const shareRatio = totalLoanPrincipal > 0 ? amount / totalLoanPrincipal : 1;
  const { totalProfit, monthlyIncome } = useMemo(() => {
    const { totalBorrowerInterest: interest } = estimateBorrowerSchedule(
      totalLoanPrincipal, annualRate, termMonths, currentLoan?.productAmortizationType,
    );
    const profit = Math.round(interest * shareRatio);
    return {
      totalProfit: profit,
      monthlyIncome: termMonths > 0 ? Math.round((amount + profit) / termMonths) : 0,
    };
  }, [amount, annualRate, shareRatio, termMonths, totalLoanPrincipal, currentLoan?.productAmortizationType]);

  const deferredSigning = currentLoan?.contractFlowVersion === 2;
  const acceptedAt = deferredSigning ? persistedInvestment?.fundingAuthorizedAt : persistedInvestment?.acceptedAt ?? persistedInvestment?.signedAt;
  const acceptanceId = deferredSigning ? persistedInvestment?.referenceCode : persistedInvestment?.investorAcceptanceId;
  const accepted = deferredSigning ? persistedInvestment?.fundingState === 'CONFIRMED' : Boolean(acceptedAt && acceptanceId);
  const resourceError = investmentsResource.error || marketplaceResource.error;
  const finalAgreementAvailable = ['FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED'].includes(
    currentLoan?.status ?? '',
  );

  const viewFinalAgreement = () => {
    if (!resolvedLoanId) return;
    if (deferredSigning) return router.push(signingRoute(resolvedLoanId));
    router.push({
      pathname: '/(app)/loans/contract-viewer',
      params: {
        ...(finalAgreementAvailable ? { final: 'true' } : {}),
        loanId: resolvedLoanId,
        role: 'investor',
      },
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={() => router.back()}
        title={t('ui.investor.confirmationTitle')}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 24, 40) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.sectionHeader}>
            <View style={[styles.iconBox, { backgroundColor: accepted ? modernBankingColors.successBackground : modernBankingColors.warningBackground }]}>
              {accepted ? (
                <CircleCheck color={modernBankingColors.success} size={16} />
              ) : (
                <LockKeyhole color={modernBankingColors.warning} size={16} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                {deferredSigning ? (accepted ? t('signing.funded') : t('signing.pendingFunding'))
                  : accepted ? t('ui.investor.acceptanceSaved') : t('ui.investor.acceptancePending')}
              </AppText>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <View style={styles.sectionHeader}>
            <View style={[styles.iconBox, { backgroundColor: `${theme.primary}15` }]}>
              <Landmark color={theme.primary} size={16} />
            </View>
            <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
              {deferredSigning ? t('ui.investor.confirmationInfo') : t('ui.investor.contractInfo')}
            </AppText>
          </View>

          <View style={styles.rowsList}>
            <View style={styles.row}>
              <AppText color="mutedForeground" style={styles.rowLabel}>{t('ui.investor.contributedAmount')}</AppText>
              <AppText style={[styles.rowVal, { color: theme.primary, fontWeight: '700' }]}>{formatVnd(amount, locale)}</AppText>
            </View>
            <View style={styles.row}>
              <AppText color="mutedForeground" style={styles.rowLabel}>{t('ui.loan.purpose')}</AppText>
              <AppText style={[styles.rowVal, { color: theme.foreground }]}>{purpose}</AppText>
            </View>
            <View style={styles.row}>
              <AppText color="mutedForeground" style={styles.rowLabel}>{t('ui.investor.scale')}</AppText>
              <AppText style={[styles.rowVal, { color: theme.foreground }]}>{`${quantity} ${t('ui.investor.shares', { quantity: '', percentage: '' }).replace(/\s*\(.*\)/, '').trim()}`}</AppText>
            </View>
            <View style={styles.row}>
              <AppText color="mutedForeground" style={styles.rowLabel}>{t('ui.common.term')}</AppText>
              <AppText style={[styles.rowVal, { color: theme.foreground }]}>{`${termMonths} ${t('ui.common.months')}`}</AppText>
            </View>
            <View style={styles.row}>
              <AppText color="mutedForeground" style={styles.rowLabel}>{t('ui.investor.annualRateLabel')}</AppText>
              <AppText style={[styles.rowVal, { color: modernBankingColors.warning, fontWeight: '700' }]}>{t('ui.investor.annualRate', { rate: annualRate.toFixed(1) })}</AppText>
            </View>
            <View style={styles.row}>
              <AppText color="mutedForeground" style={styles.rowLabel}>{t('ui.investor.monthlyIncome')}</AppText>
              <AppText style={[styles.rowVal, { color: theme.foreground }]}>{formatVnd(monthlyIncome, locale)}</AppText>
            </View>
            <View style={styles.row}>
              <AppText color="mutedForeground" style={styles.rowLabel}>{t('ui.investor.estimatedProfit', { rate: '' }).replace(/\s*\(.*\)/, '')}</AppText>
              <AppText style={[styles.rowVal, { color: modernBankingColors.success, fontWeight: '700' }]}>+{`${formatVnd(totalProfit, locale)}`}</AppText>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <View style={[styles.evidenceBox, { backgroundColor: `${theme.primary}08`, borderColor: `${theme.primary}25` }]}>
            <ShieldCheck color={theme.primary} size={16} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText style={[styles.evidenceTitle, { color: theme.foreground }]}>
                {deferredSigning ? (hasSigningAgreement(currentLoan) ? t('signing.readyToSign') : t('signing.waitForFunding'))
                  : t('ui.investor.acceptanceEvidence')}
              </AppText>
              {!deferredSigning && !accepted ? (
                <AppText color="mutedForeground" style={styles.evidenceText}>
                  {t('ui.investor.acceptanceRule')}
                </AppText>
              ) : null}
            </View>
          </View>

          <View style={styles.rowsList}>
            {acceptedAt ? (
              <View style={styles.row}>
                <AppText color="mutedForeground" style={styles.rowLabel}>{deferredSigning ? t('signing.fundedAt') : t('ui.investor.acceptanceTime')}</AppText>
                <AppText style={[styles.rowVal, { color: theme.foreground }]}>{formatLocaleDateTime(acceptedAt, locale)}</AppText>
              </View>
            ) : null}
            {acceptanceId ? (
              <View style={styles.row}>
                <AppText color="mutedForeground" style={styles.rowLabel}>{t('ui.investor.evidenceCode')}</AppText>
                <AppText style={[styles.rowVal, { color: theme.foreground }]} selectable>{acceptanceId}</AppText>
              </View>
            ) : null}
          </View>

          {resourceError ? (
            <View style={[styles.errorBox, { backgroundColor: `${theme.destructive}15` }]}>
              <AppText color="destructive" style={{ fontSize: 13 }}>
                {apiErrorMessage(resourceError)}
              </AppText>
            </View>
          ) : null}

        </View>

          <View style={styles.buttonsCol}>
            {currentLoan && (!deferredSigning || hasSigningAgreement(currentLoan)) ? <AppButton
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              onPress={viewFinalAgreement}
              style={{ ...styles.secondaryButton, borderColor: theme.primary, height: 50, minHeight: 50, borderRadius: 12 }}
              textStyle={{ color: theme.primary, fontSize: 14, fontWeight: '700' }}
            >
              {deferredSigning ? t('signing.viewProgress') : t('ui.investor.finalContract')}
            </AppButton> : null}
            {accepted || deferredSigning ? (
              <AppButton
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                onPress={() => router.replace('/portfolio')}
                style={{ height: 50, minHeight: 50, borderRadius: 12 }}
                textStyle={{ color: modernBankingColors.white, fontSize: 15, fontWeight: '700' }}
              >
                {t('ui.investor.portfolio')}
              </AppButton>
            ) : null}
          </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    alignSelf: 'center',
    gap: 8,
    maxWidth: 520,
    paddingHorizontal: cardLayout.gutter,
    paddingTop: 8,
    width: '100%',
  },
  section: {
    borderColor: modernBankingColors.border,
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
    width: '100%',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  rowsList: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 3,
  },
  rowLabel: {
    fontSize: 13.5,
  },
  rowVal: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'right',
  },
  evidenceBox: {
    alignItems: 'flex-start',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 9,
    padding: 11,
    marginTop: 4,
  },
  evidenceTitle: { fontSize: 14, fontWeight: '700' },
  evidenceText: { fontSize: 13, lineHeight: 19 },
  secondaryButton: {
    backgroundColor: 'transparent',
    borderRadius: 8,
    borderWidth: 1,
    elevation: 0,
    height: 46,
    minHeight: 46,
  },
  buttonsCol: {
    gap: 8,
  },
  errorBox: { borderRadius: 10, marginTop: 4, padding: 10 },
});
