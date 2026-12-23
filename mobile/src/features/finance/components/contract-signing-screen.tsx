import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { CheckCircle2, Clock3, FileText, RefreshCw } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErrorState, InfoCard, LoadingState, ProgressBar } from '@/components/finance/finance-ui';
import { GradientHeader } from '@/components/navigation/app-header';
import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { startForegroundPolling } from '@/services/foreground-polling';

import { financeApi, type Signing, useFinanceResource } from '../api/finance.api';
import { signingProgress } from '../utils/contract-signing';
import { formatLocaleDateTime, formatVnd } from '../utils/formatters';
import { AgreementSignatureForm } from './agreement-signature-form';

export function ContractSigningScreen() {
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const theme = useTheme();
  const router = useRouter();
  const { t } = useI18n();
  const { contentMaxWidth, horizontalPadding } = useResponsive();
  const { bottom } = useSafeAreaInsets();
  const { data, error, loading, reload } = useFinanceResource(
    useCallback(() => (loanId ? financeApi.signing(loanId) : Promise.resolve(null)), [loanId]),
    { autoLoad: false },
  );
  const agreement = data?.loanId === loanId ? data : null;
  const watch = !agreement || agreement.status === 'PENDING';
  useFocusEffect(
    useCallback(() => {
      const stop = reload();
      return stop;
    }, [reload]),
  );
  useFocusEffect(
    useCallback(() => {
      if (watch) return startForegroundPolling(reload, 10_000);
    }, [watch, reload]),
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader
        onBack={() => router.back()}
        title={t('signing.title')}
        rightAction={
          <Pressable
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('signing.smartCaRetry')}
            disabled={loading}
            onPress={reload}
          >
            <RefreshCw size={19} color={theme.primaryForeground} />
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={{
          alignItems: 'center',
          paddingHorizontal: horizontalPadding,
          paddingVertical: 16,
          paddingBottom: bottom + 24,
        }}
      >
        <View style={{ width: '100%', maxWidth: contentMaxWidth, gap: 16 }}>
          {!agreement ? (
            loading ? (
              <LoadingState />
            ) : (
              <ErrorState message={error ? t('signing.error') : t('signing.loadingAgreement')} onRetry={reload} />
            )
          ) : (
            <AgreementDetails
              key={agreement.contractId + agreement.documentHash + agreement.mySignerId}
              agreement={agreement}
              reload={reload}
              stale={Boolean(error)}
            />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function AgreementDetails({
  agreement,
  reload,
  stale,
}: {
  agreement: Signing;
  reload: () => void;
  stale: boolean;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const theme = useTheme();
  const [now, setNow] = useState(Date.now);
  const { me, pending, canSign, countdown, expired } = signingProgress(agreement, now);
  useFocusEffect(
    useCallback(() => {
      if (pending && !expired) return startForegroundPolling(() => setNow(Date.now()), 1000, true);
    }, [pending, expired]),
  );

  const cancelled = agreement.status === 'CANCELLED';
  const finished = !cancelled && (agreement.status === 'ACTIVE' || agreement.status === 'COMPLETED');
  const title = cancelled
    ? t('signing.cancelled')
    : expired
      ? t('signing.expired')
      : agreement.status === 'COMPLETED'
        ? t('signing.completed')
        : finished
          ? t('signing.allSigned')
          : me?.status === 'SIGNED'
            ? t('signing.waitingOthers')
            : t('signing.unsigned');
  const labels = {
    PENDING: t('signing.unsigned'),
    SIGNING: t('signing.signature'),
    SIGNED: t('finance.loanApplicationReview.contractSigned'),
    DECLINED: t('signing.declined'),
    EXPIRED: t('signing.expired'),
  };
  const progress = agreement.totalCount > 0 ? (100 * agreement.signedCount) / agreement.totalCount : 0;
  const parties = [...agreement.signers].sort(
    (a, b) => Number(b.role === 'BORROWER') - Number(a.role === 'BORROWER'),
  );

  return (
    <>
      <InfoCard style={{ gap: 10 }}>
        <View style={styles.row}>
          <AppText color="mutedForeground" variant="bodyStrong">
            {agreement.referenceCode}
          </AppText>
          <AppText color="mutedForeground" variant="caption">
            {t('finance.loanApplicationReview.contractVersion', { version: agreement.version })}
          </AppText>
        </View>
        <AppText style={styles.amount}>{formatVnd(agreement.amount, locale)}</AppText>
        <AppText color="mutedForeground">
          {agreement.termMonths} {t('finance.loanPreview.months')} · {agreement.annualInterestRate}%/
          {t('finance.loanPreview.perYear')}
        </AppText>
        <AppText
          color={cancelled || expired ? 'destructive' : finished ? 'success' : 'primary'}
          variant="bodyStrong"
        >
          {title}
        </AppText>
        <View style={styles.row}>
          <AppText variant="bodyStrong">{t('signing.signingProgress')}</AppText>
          <AppText color="primary" variant="bodyStrong">
            {agreement.signedCount}/{agreement.totalCount}
          </AppText>
        </View>
        <ProgressBar value={progress} />
        {pending && !expired && (
          <View style={[styles.row, styles.deadline, { backgroundColor: theme.surfaceSecondary }]}>
            <Clock3 color={theme.mutedForeground} size={17} />
            <View style={styles.flex}>
              <AppText color="mutedForeground" variant="caption">
                {t('signing.deadline')}
              </AppText>
              <AppText variant="bodyStrong">{formatLocaleDateTime(agreement.deadlineAt, locale)}</AppText>
            </View>
            <AppText style={styles.timer} color="primary">
              {countdown}
            </AppText>
          </View>
        )}
        {expired ? <AppText color="mutedForeground">{t('signing.expiredBody')}</AppText> : null}
        {cancelled ? <AppText color="mutedForeground">{t('signing.cancelledBody')}</AppText> : null}
      </InfoCard>
      <InfoCard style={{ gap: 0 }}>
        {parties.map((party, index) => {
          const signed = party.status === 'SIGNED';
          const isBorrower = party.role === 'BORROWER';
          const share =
            agreement.amount > 0
              ? ((100 * party.amount) / agreement.amount).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US', {
                  maximumFractionDigits: 3,
                })
              : null;
          return (
            <View
              key={party.id}
              style={[
                styles.row,
                styles.party,
                { borderTopColor: theme.border, borderTopWidth: index ? StyleSheet.hairlineWidth : 0 },
              ]}
            >
              <View style={styles.flex}>
                <AppText variant="caption" color="mutedForeground">
                  {isBorrower ? t('signing.borrower') : t('signing.investor')}
                  {party.id === me?.id ? ' · ' + t('signing.you') : ''}
                </AppText>
                <AppText variant="bodyStrong">{party.displayName}</AppText>
                {!isBorrower && (
                  <AppText>
                    {formatVnd(party.amount, locale)}
                    {share ? ' · ' + share + '%' : ''}
                  </AppText>
                )}
                {signed && party.signedAt && (
                  <AppText variant="caption" color="mutedForeground">
                    {party.signatureMethod === 'SMART_CA'
                      ? 'SmartCA'
                      : t('finance.loanApplicationReview.handwritten')}
                    {' · '}
                    {formatLocaleDateTime(party.signedAt, locale)}
                  </AppText>
                )}
              </View>
              <View style={styles.partyStatus}>
                {signed && <CheckCircle2 color={theme.success} size={15} />}
                <AppText variant="caption" color={signed ? 'success' : 'mutedForeground'}>
                  {labels[party.status]}
                </AppText>
              </View>
            </View>
          );
        })}
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: '/(app)/loans/contract-viewer',
              params: { loanId: agreement.loanId, final: 'true', revision: agreement.documentHash },
            })
          }
          style={[styles.document, { backgroundColor: theme.surfaceSecondary }]}
        >
          <FileText size={18} color={theme.primary} />
          <AppText color="primary" variant="bodyStrong">
            {t('signing.pdf')}
          </AppText>
        </Pressable>
      </InfoCard>
      {stale && <ErrorState message={t('signing.error')} onRetry={reload} />}
      {canSign && !stale ? <AgreementSignatureForm agreement={agreement} reload={reload} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  amount: { fontSize: 26, fontWeight: '700' },
  flex: { flex: 1, gap: 3 },
  deadline: { borderRadius: 12, padding: 12, marginTop: 6 },
  timer: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  party: { paddingVertical: 12 },
  partyStatus: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '40%' },
  document: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 13,
    borderRadius: 10,
    gap: 8,
    marginTop: 8,
  },
});
