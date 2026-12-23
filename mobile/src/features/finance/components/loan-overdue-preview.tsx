import { ChevronLeft, ChevronRight, Clock3 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import type { ApiRepaymentPreview } from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';

export function LoanOverduePreview({
  preview,
}: {
  preview: Pick<ApiRepaymentPreview, 'overduePreview' | 'installments'>;
}) {
  const theme = useTheme();
  const { locale, t } = useI18n();
  const [index, setIndex] = useState(0);
  const [days, setDays] = useState(7);
  const policy = preview.overduePreview;
  const period = preview.installments[index];
  const charges = policy?.installments.find(item => item.installmentNumber === period?.installmentNumber)?.charges;
  const estimate = charges?.find(item => item.daysLate === days) ?? charges?.[0];
  const panel = [styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }];

  if (!policy || !period || !charges || !estimate) {
    return (
      <View style={panel}>
        <AppText color="mutedForeground">{t('finance.loanPreview.late.unavailable')}</AppText>
      </View>
    );
  }

  const extra = estimate.overduePrincipalInterest + estimate.lateInterestOnUnpaidInterest;
  const rows = [
    { label: t('finance.loanPreview.late.scheduled'), amount: period.total },
    { label: t('finance.loanPreview.late.principal'), amount: estimate.overduePrincipalInterest },
    { label: t('finance.loanPreview.late.interest'), amount: estimate.lateInterestOnUnpaidInterest },
  ];

  const step = (direction: -1 | 1) => {
    const target = index + direction;
    const disabled = target < 0 || target >= preview.installments.length;
    const Icon = direction < 0 ? ChevronLeft : ChevronRight;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={direction < 0 ? t('finance.loanPreview.late.prev') : t('finance.loanPreview.late.next')}
        disabled={disabled}
        onPress={() => {
          setDays(estimate.daysLate);
          setIndex(target);
        }}
        style={[styles.step, { borderColor: theme.border, opacity: disabled ? 0.3 : 1 }]}
      >
        <Icon size={20} color={theme.primary} />
      </Pressable>
    );
  };

  return (
    <View style={panel}>
      <View style={styles.heading}>
        <Clock3 color={theme.primary} size={18} />
        <AppText variant="bodyStrong">{t('finance.loanPreview.late.title')}</AppText>
      </View>
      <View style={styles.row}>
        {step(-1)}
        <View style={styles.period}>
          <AppText variant="bodyStrong">
            {t('finance.loanPreview.late.period', { current: period.installmentNumber, count: preview.installments.length })}
          </AppText>
          <AppText color="mutedForeground" variant="caption">
            {t('finance.loanPreview.late.due', { date: formatLocaleDate(period.dueDate, locale) })}
          </AppText>
        </View>
        {step(1)}
      </View>
      <View style={styles.options}>
        <AppText variant="label">{t('finance.loanPreview.late.days')}</AppText>
        <View style={styles.days}>
          {charges.map(({ daysLate }) => {
            const selected = daysLate === estimate.daysLate;
            return (
              <Pressable
                key={daysLate}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={t('finance.loanPreview.late.dayOption', { days: daysLate })}
                onPress={() => setDays(daysLate)}
                style={[styles.day, charges.length > 7 && styles.wideDay, {
                  backgroundColor: selected ? theme.primary : theme.surface,
                  borderColor: selected ? theme.primary : theme.border,
                }]}
              >
                <AppText variant="label" style={{ color: selected ? theme.primaryForeground : theme.foreground }}>
                  {daysLate}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View accessibilityLiveRegion="polite" style={[styles.summary, { backgroundColor: theme.primary + '10' }]}>
        <AppText variant="caption">{t('finance.loanPreview.late.extra', { days: estimate.daysLate })}</AppText>
        <AppText variant="title" style={{ color: theme.primary }}>+{formatVnd(extra, locale)}</AppText>
        {policy.penaltyEnabled && estimate.capped ? <AppText variant="caption">{t('finance.loanPreview.late.cap')}</AppText> : null}
      </View>
      {rows.map(row => (
        <View key={row.label} style={styles.row}>
          <AppText variant="caption" color="mutedForeground" style={styles.label}>{row.label}</AppText>
          <AppText variant="label">{formatVnd(row.amount, locale)}</AppText>
        </View>
      ))}
      <View style={[styles.row, styles.total, { borderColor: theme.border }]}>
        <AppText variant="bodyStrong" style={styles.label}>{t('finance.loanPreview.late.total')}</AppText>
        <AppText variant="bodyStrong" style={{ color: theme.primary }}>{formatVnd(period.total + extra, locale)}</AppText>
      </View>
      <AppText variant="caption" color="mutedForeground">
        {!policy.penaltyEnabled
          ? t('finance.loanPreview.late.disabled')
          : [
              policy.gracePeriodDays > 0 ? t('finance.loanPreview.late.grace', { days: policy.gracePeriodDays }) : '',
              policy.penaltyBase === 'LOAN_PRINCIPAL_OUTSTANDING'
                ? t('finance.loanPreview.late.baseLoan')
                : t('finance.loanPreview.late.basePeriod'),
              t('finance.loanPreview.late.note'),
            ].filter(Boolean).join(' ')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 14, gap: 14, borderWidth: 1, borderRadius: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  step: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1 },
  period: { flex: 1, alignItems: 'center', gap: 2 },
  options: { gap: 8 },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  wideDay: { flexBasis: '21%' },
  day: { minWidth: 32, minHeight: 44, paddingHorizontal: 3, flexGrow: 1, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 8 },
  summary: { padding: 12, gap: 3, borderRadius: 10, alignItems: 'center' },
  label: { flex: 1 },
  total: { borderTopWidth: 1, paddingTop: 12 },
});
